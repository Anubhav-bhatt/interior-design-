import { renderToString } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";

import {
  assertSameOrigin,
  formFailure,
  pagePath,
  privateRouteHeaders,
  safeRedirect,
  sessionCookieHeader,
  toSignIn,
  type AccountReply,
} from "~/lib/account/api.server";
import { accountMeta } from "~/lib/account/meta";
import Account from "~/routes/account";
import Register from "~/routes/account.register";
import SignIn from "~/routes/account.sign-in";

const request = (url: string, headers: Record<string, string> = {}) =>
  new Request(url, { headers });

function render(Component: () => React.JSX.Element, url: string, loaderData: unknown): string {
  const Stub = createRoutesStub([{ id: "page", path: url.split("?")[0], Component }]);
  return renderToString(
    <Stub initialEntries={[url]} hydrationData={{ loaderData: { page: loaderData } }} />,
  );
}

const text = (html: string): string =>
  html
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");

describe("redirects after signing in", () => {
  it("keeps paths on this site", () => {
    expect(safeRedirect("/account")).toBe("/account");
    expect(safeRedirect("/shop?q=wool#top")).toBe("/shop?q=wool#top");
    expect(safeRedirect("/products/../account")).toBe("/account");
  });

  it("refuses anything that could leave the site", () => {
    for (const target of [
      "//evil.example",
      "https://evil.example",
      "/\\evil.example",
      "javascript:alert(1)",
      "evil.example",
      "",
      null,
      "/%2F%2Fevil.example",
    ]) {
      const result = safeRedirect(target);
      expect(result.startsWith("/"), String(target)).toBe(true);
      expect(result.startsWith("//"), String(target)).toBe(false);
      expect(result, String(target)).not.toContain("evil.example/");
    }
    expect(safeRedirect("//evil.example")).toBe("/account");
    expect(safeRedirect("/\\evil.example")).toBe("/account");
  });
});

describe("talking to the account API", () => {
  it("forwards only the session cookie", () => {
    const req = request("http://shop.test/account", {
      cookie: "theme=dark; cc_session=abc; _ga=tracking; __Host-cc_session=def",
    });
    expect(sessionCookieHeader(req)).toBe("cc_session=abc; __Host-cc_session=def");
    expect(sessionCookieHeader(request("http://shop.test/", { cookie: "theme=dark" }))).toBeNull();
  });

  it("accepts form posts from this origin only", () => {
    const post = (headers: Record<string, string>) =>
      new Request("http://shop.test/account/sign-in", { method: "POST", headers });
    expect(() => {
      assertSameOrigin(post({ origin: "http://shop.test" }));
    }).not.toThrow();
    const refused: Record<string, string>[] = [
      {},
      { origin: "https://evil.example" },
      { origin: "null" },
      { origin: "http://shop.test", "sec-fetch-site": "cross-site" },
    ];
    for (const headers of refused) {
      expect(() => {
        assertSameOrigin(post(headers));
      }, JSON.stringify(headers)).toThrow();
    }
  });

  it("explains failures in words a customer can act on", () => {
    const reply = (
      status: number,
      problem: AccountReply<unknown>["problem"],
      retryAfterSeconds: number | null = null,
    ): AccountReply<unknown> => ({
      status,
      data: null,
      problem,
      setCookies: [],
      retryAfterSeconds,
    });
    expect(
      formFailure(reply(429, { code: "TOO_MANY_ATTEMPTS", message: "x" }, 840), "").message,
    ).toBe("Too many attempts. Try again in 14 minutes.");
    expect(formFailure(reply(403, { code: "FORBIDDEN_ORIGIN", message: "x" }), "").message).toMatch(
      /expired/,
    );
    expect(
      formFailure(
        reply(400, {
          code: "VALIDATION_ERROR",
          message: "x",
          details: [{ path: "password", message: "Use at least 12 characters." }],
        }),
        "",
      ),
    ).toEqual({
      ok: false,
      message: null,
      fieldErrors: { password: "Use at least 12 characters." },
    });
    expect(
      formFailure(
        reply(401, { code: "INVALID_CREDENTIALS", message: "Email or password is incorrect." }),
        "",
      ).message,
    ).toBe("Email or password is incorrect.");
  });

  it("returns customers to the page itself, not to the framework's data address for it", () => {
    // Phase 07 fix: moving between pages without a reload requests "/account.data?_routes=…".
    const viaLink = toSignIn(request("http://shop.test/account.data?_routes=routes%2Faccount"));
    expect(viaLink.headers.get("location")).toBe("/account/sign-in?redirectTo=%2Faccount");

    expect(
      pagePath(request("http://shop.test/account.data?welcome=1&_routes=routes%2Faccount")),
    ).toBe("/account?welcome=1");
    expect(pagePath(request("http://shop.test/_root.data"))).toBe("/");
    expect(pagePath(request("http://shop.test/account"))).toBe("/account");
    expect(pagePath(request("http://shop.test/shop?q=wool"))).toBe("/shop?q=wool");
  });

  it("sends signed-out visitors to sign in and back, saying when a session has ended", () => {
    const fresh = toSignIn(request("http://shop.test/account"));
    expect(fresh.status).toBe(302);
    expect(fresh.headers.get("location")).toBe("/account/sign-in?redirectTo=%2Faccount");

    const ended = toSignIn(request("http://shop.test/account", { cookie: "cc_session=old" }), [
      "cc_session=; Max-Age=0",
    ]);
    expect(ended.headers.get("location")).toBe("/account/sign-in?redirectTo=%2Faccount&expired=1");
    expect(ended.headers.get("cache-control")).toBe("no-store");
    expect(ended.headers.getSetCookie()).toEqual(["cc_session=; Max-Age=0"]);
  });

  it("marks account pages private and passes cookie changes on", () => {
    const actionHeaders = new Headers();
    actionHeaders.append("Set-Cookie", "cc_session=new; Path=/; HttpOnly");
    const headers = privateRouteHeaders({ actionHeaders, loaderHeaders: new Headers() });

    expect(headers.get("cache-control")).toBe("no-store");
    expect(headers.get("referrer-policy")).toBe("same-origin");
    expect(headers.getSetCookie()).toEqual(["cc_session=new; Path=/; HttpOnly"]);
    expect(accountMeta("Sign in")).toContainEqual({ name: "robots", content: "noindex, nofollow" });
  });
});

describe("account pages, server-rendered", () => {
  it("sign in: two labelled fields, one action, and the way to register", () => {
    const html = render(SignIn, "/account/sign-in", {
      redirectTo: "/account",
      notice: "Your session has ended. Please sign in again.",
    });

    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toMatch(/<form[^>]*method="post"/);
    expect(html).toMatch(/autoComplete="email"|autocomplete="email"/i);
    expect(html).toMatch(/autocomplete="current-password"/i);
    expect(html.match(/type="submit"/g)).toHaveLength(1);
    expect(text(html)).toContain("Your session has ended. Please sign in again.");
    expect(html).toContain('href="/account/register"');
    expect(html).toContain('href="/account/forgot-password"');
    expect(html).not.toMatch(/cc_session|password_hash/);
  });

  it("register: name optional, the password rule stated up front", () => {
    const html = render(Register, "/account/register", { redirectTo: "/account" });

    expect(text(html)).toContain("Name (optional)");
    expect(html).toMatch(/autocomplete="new-password"/i);
    expect(text(html)).toContain("At least 12 characters");
    expect(html.match(/type="submit"/g)).toHaveLength(1);
  });

  it("account overview: who is signed in, details, password, devices and sign-out", () => {
    const html = render(Account, "/account", {
      customer: {
        email: "asha@example.in",
        name: "Asha",
        emailVerified: false,
        memberSince: "2026-11-15T00:00:00.000Z",
      },
      liveSessions: 2,
      welcome: false,
    });
    const words = text(html);

    expect(words).toContain("Hello, Asha");
    expect(words).toContain("Signed in as asha@example.in");
    expect(words).toContain("Please confirm your email address");
    expect(words).toContain("Signed in on 2 devices, including this one.");
    expect(words).toContain("Sign out of other devices");
    expect(html).toMatch(/<form[^>]*action="\/account\/sign-out"/);
    expect(words).not.toMatch(/wishlist|cart|checkout|order/i);
  });
});
