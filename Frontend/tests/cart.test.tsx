import { renderToString } from "react-dom/server";
import { createRoutesStub, RouterContextProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SiteHeader } from "~/components/layout/SiteHeader";
import {
  apiCookieHeader,
  mayHaveBag,
  pageHeaders,
  sessionCookieHeader,
} from "~/lib/account/api.server";
import { freshBagCount } from "~/lib/cart/bag-context.server";
import { addToBag, bagCountCookie, changeBag, loadBag, toBag } from "~/lib/cart/bag.server";
import { EMPTY_BAG, itemCount, type Bag, type BagActionResult } from "~/lib/cart/types";
import { loader as rootLoader, shouldRevalidate as rootShouldRevalidate } from "~/root";
import Cart from "~/routes/cart";

/*
 * Phase 07: the storefront's side of the shopping bag. The cart API itself is
 * covered by the backend's integration tests; here the API is a stub, and what
 * is checked is what this server sends it, what it does with the answers, and
 * what the pages render.
 */

const ITEM = "018f6b1e-0000-7000-8000-000000000001";
const OTHER = "018f6b1e-0000-7000-8000-000000000002";

const apiLine = (overrides: object = {}) => ({
  id: ITEM,
  sku: "SYN-PLAIN-CHALK-120X180",
  product: {
    name: "Synthetic Plain Weave (test fixture)",
    slug: "synthetic-plain-weave",
    productType: "standard",
  },
  color: "Chalk",
  size: { shape: "rectangle", widthMm: 1200, lengthMm: 1800 },
  images: [],
  quantity: 2,
  maxQuantity: 4,
  unitPrice: { currency: "INR", amountPaise: 4_800_000 },
  lineTotal: { currency: "INR", amountPaise: 9_600_000 },
  status: "available",
  issue: null,
  previousUnitPrice: null,
  ...overrides,
});

const apiCart = (lines: object[] = [apiLine()], overrides: object = {}) => ({
  lines,
  count: 2,
  subtotal: { currency: "INR", amountPaise: 9_600_000 },
  hasIssues: false,
  ...overrides,
});

interface Sent {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string | null;
}

/** Stands in for the cart API: records what it was sent and answers as told. */
function stubApi(status: number, body: unknown, setCookies: string[] = []): Sent[] {
  const sent: Sent[] = [];
  vi.stubGlobal("fetch", (url: string, init: RequestInit = {}) => {
    sent.push({
      url,
      method: init.method ?? "GET",
      headers: Object.fromEntries(Object.entries(init.headers ?? {})),
      body: typeof init.body === "string" ? init.body : null,
    });
    const headers = new Headers({ "content-type": "application/json" });
    for (const cookie of setCookies) headers.append("set-cookie", cookie);
    return Promise.resolve(new Response(JSON.stringify(body), { status, headers }));
  });
  return sent;
}

const browser = (url: string, cookie?: string, init: RequestInit = {}) =>
  new Request(url, {
    ...init,
    headers: {
      ...(cookie === undefined ? {} : { cookie }),
      origin: "http://shop.test",
      ...(init.headers as Record<string, string> | undefined),
    },
  });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const text = (html: string): string =>
  html
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");

describe("what the cart API is sent", () => {
  it("forwards the session and the guest bag, and no other cookie", () => {
    const request = browser(
      "http://shop.test/cart",
      "theme=dark; cc_session=abc; _ga=tracking; cc_cart=guest; cc_bag=3; __Host-cc_cart=g2",
    );
    expect(apiCookieHeader(request)).toBe("cc_session=abc; cc_cart=guest; __Host-cc_cart=g2");
    // Phase 06's rule for "is someone signed in" is unchanged.
    expect(sessionCookieHeader(request)).toBe("cc_session=abc");
    expect(mayHaveBag(request)).toBe(true);
    expect(mayHaveBag(browser("http://shop.test/", "theme=dark; cc_bag=3"))).toBe(false);
  });

  it("does not ask the API at all for a browser that cannot have a bag", async () => {
    const sent = stubApi(200, { data: apiCart() });
    const { bag, setCookies } = await loadBag(browser("http://shop.test/cart", "theme=dark"));
    expect(bag).toEqual(EMPTY_BAG);
    expect(setCookies).toEqual([]);
    expect(sent).toEqual([]);
  });

  it("adds by SKU only: no price, no cart, no customer", async () => {
    const sent = stubApi(200, { data: apiCart() }, ["cc_cart=new; Path=/; HttpOnly"]);
    const outcome = await addToBag(
      browser("http://shop.test/products/x", "cc_session=abc; other=1", { method: "POST" }),
      "SYN-PLAIN-CHALK-120X180",
      "0123456789abcdef0123456789abcdef",
    );

    expect(sent).toHaveLength(1);
    expect(sent[0]?.url).toMatch(/\/api\/v1\/cart\/items$/);
    expect(sent[0]?.method).toBe("POST");
    expect(JSON.parse(sent[0]?.body ?? "{}")).toEqual({
      sku: "SYN-PLAIN-CHALK-120X180",
      quantity: 1,
      requestKey: "0123456789abcdef0123456789abcdef",
    });
    expect(sent[0]?.headers.cookie).toBe("cc_session=abc");
    expect(sent[0]?.headers.origin).toBe("http://shop.test");
    expect(outcome).toEqual({
      result: { ok: true, sku: "SYN-PLAIN-CHALK-120X180", message: "Added to your bag." },
      status: 200,
      setCookies: ["cc_cart=new; Path=/; HttpOnly"],
      count: 2,
    });
  });

  it("leaves out a request key that is not well formed, and never sends a malformed SKU", async () => {
    const sent = stubApi(200, { data: apiCart() });
    await addToBag(
      browser("http://shop.test/p", undefined, { method: "POST" }),
      "SYN-A",
      "<script>",
    );
    expect(JSON.parse(sent[0]?.body ?? "{}")).toEqual({ sku: "SYN-A", quantity: 1 });

    const refused = await addToBag(
      browser("http://shop.test/p", undefined, { method: "POST" }),
      "syn'; DROP TABLE carts;--",
      "",
    );
    expect(refused.result.ok).toBe(false);
    expect(refused.status).toBe(400);
    expect(sent).toHaveLength(1);
  });

  it("changes a quantity with PATCH and removes with a body-less DELETE", async () => {
    const sent = stubApi(200, { data: apiCart() });
    const request = () => browser("http://shop.test/cart", "cc_cart=guest", { method: "POST" });

    const updated = await changeBag(request(), { intent: "update", itemId: ITEM, quantity: 3 });
    const removed = await changeBag(request(), { intent: "remove", itemId: ITEM });

    expect(updated.result).toEqual({ ok: true, message: null, itemId: ITEM });
    expect(removed.result.ok).toBe(true);
    expect(sent.map((call) => `${call.method} ${new URL(call.url).pathname}`)).toEqual([
      `PATCH /api/v1/cart/items/${ITEM}`,
      `DELETE /api/v1/cart/items/${ITEM}`,
    ]);
    expect(JSON.parse(sent[0]?.body ?? "{}")).toEqual({ quantity: 3 });
    expect(sent[1]?.body).toBeNull();
    expect(sent[1]?.headers["content-type"]).toBeUndefined();
    expect(sent[1]?.headers.origin).toBe("http://shop.test");
  });

  it("never puts a line ID it has not checked into the API's path", async () => {
    const sent = stubApi(200, { data: apiCart() });
    for (const itemId of ["../../auth/logout", "1", "", `${ITEM}/../x`, ITEM.toUpperCase()]) {
      const outcome = await changeBag(browser("http://shop.test/cart", "cc_cart=g"), {
        intent: "remove",
        itemId,
      });
      expect(outcome.status, itemId).toBe(404);
    }
    for (const quantity of [0, -1, 1.5, Number.NaN]) {
      const outcome = await changeBag(browser("http://shop.test/cart", "cc_cart=g"), {
        intent: "update",
        itemId: ITEM,
        quantity,
      });
      expect(outcome.status, String(quantity)).toBe(400);
    }
    expect(sent).toEqual([]);
  });
});

describe("caching of pages that carry the bag count", () => {
  it("lets browsers, but never shared caches, keep a public page", () => {
    const headers = pageHeaders({ actionHeaders: new Headers() });
    expect(headers.get("cache-control")).toBe("private, no-cache");
    expect(headers.get("vary")).toBe("Cookie");
  });

  it("does not store the answer to a form at all", () => {
    const headers = pageHeaders({ actionHeaders: new Headers({ "Cache-Control": "no-store" }) });
    expect(headers.get("cache-control")).toBe("no-store");
  });

  it("reports the bag's new size after a change, and nothing after a refusal", async () => {
    stubApi(200, { data: apiCart([apiLine()], { count: 7 }) });
    const post = () => browser("http://shop.test/p", "cc_cart=g", { method: "POST" });
    expect((await addToBag(post(), "SYN-A", "")).count).toBe(7);
    expect((await changeBag(post(), { intent: "remove", itemId: ITEM })).count).toBe(7);

    stubApi(409, { error: { code: "SOLD_OUT", message: "This size is sold out." } });
    expect((await addToBag(post(), "SYN-A", "")).count).toBeNull();
    expect((await changeBag(post(), { intent: "remove", itemId: "nope" })).count).toBeNull();
  });
});

describe("what customers are told when a change is declined", () => {
  const post = () => browser("http://shop.test/p", "cc_cart=g", { method: "POST" });

  it("passes on the API's own sentence for stock and availability", async () => {
    stubApi(409, { error: { code: "SOLD_OUT", message: "This size is sold out." } });
    const soldOut = await addToBag(post(), "SYN-A", "");
    expect(soldOut).toMatchObject({
      status: 409,
      result: { ok: false, message: "This size is sold out.", sku: "SYN-A" },
    });

    stubApi(409, { error: { code: "QUANTITY_UNAVAILABLE", message: "Only 2 available." } });
    const tooMany = await changeBag(post(), { intent: "update", itemId: ITEM, quantity: 3 });
    expect(tooMany.result).toEqual({ ok: false, message: "Only 2 available.", itemId: ITEM });
  });

  it("does not repeat validation or security wording from the API", async () => {
    stubApi(400, {
      error: { code: "VALIDATION_ERROR", message: "sku: Not a valid product option" },
    });
    expect((await addToBag(post(), "SYN-A", "")).result.message).toBe(
      "This piece could not be added. Please try again.",
    );

    stubApi(403, { error: { code: "FORBIDDEN_ORIGIN", message: "internal wording" } });
    expect((await addToBag(post(), "SYN-A", "")).result.message).toMatch(/expired/);
  });

  it("answers calmly when the API is down, unreachable or breaks its contract", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    stubApi(503, { error: { code: "SERVICE_UNAVAILABLE", message: "x" } });
    const down = await addToBag(post(), "SYN-A", "");
    expect(down.status).toBe(503);
    expect(down.result.message).toMatch(/could not reach your bag/);

    vi.stubGlobal("fetch", () => Promise.reject(new Error("ECONNREFUSED 127.0.0.1:3001")));
    const unreachable = await changeBag(post(), { intent: "remove", itemId: ITEM });
    expect(unreachable.status).toBe(503);
    expect(unreachable.result.message).not.toMatch(/ECONNREFUSED|127\.0\.0\.1/);
    await expect(loadBag(browser("http://shop.test/cart", "cc_cart=g"))).rejects.toThrow();

    stubApi(200, { data: { lines: "not a list" } });
    await expect(loadBag(browser("http://shop.test/cart", "cc_cart=g"))).rejects.toThrow();
  });
});

describe("preparing the bag for display", () => {
  it("formats the API's amounts and never computes one", () => {
    const bag = toBag(
      // A subtotal that is deliberately not the sum of the lines: it must be shown as given.
      apiCart([apiLine()], { subtotal: { currency: "INR", amountPaise: 12_345_600 }, count: 2 }),
    );
    expect(bag.subtotalText).toBe("₹1,23,456");
    expect(bag.lines[0]).toMatchObject({
      id: ITEM,
      href: "/products/synthetic-plain-weave?variant=SYN-PLAIN-CHALK-120X180",
      name: "Synthetic Plain Weave (test fixture)",
      detail: "Chalk · 120 × 180 cm",
      quantity: 2,
      maxQuantity: 4,
      unitPriceText: "₹48,000",
      lineTotalText: "₹96,000",
      canBuy: true,
      note: null,
      image: null,
    });
    expect(bag.demonstration).toBe(false);
  });

  it("says what is wrong with a line in a few words", () => {
    const notes = toBag(
      apiCart([
        apiLine({
          id: ITEM,
          issue: "sold_out",
          status: "sold_out",
          lineTotal: null,
          maxQuantity: 0,
        }),
        apiLine({ id: OTHER, issue: "exceeds_stock", maxQuantity: 1 }),
        apiLine({
          id: "018f6b1e-0000-7000-8000-000000000003",
          issue: "price_changed",
          previousUnitPrice: { currency: "INR", amountPaise: 5_000_000 },
        }),
        apiLine({
          id: "018f6b1e-0000-7000-8000-000000000004",
          issue: "unavailable",
          status: "unavailable",
          lineTotal: null,
        }),
      ]),
    ).lines.map((line) => [line.note, line.canBuy, line.lineTotalText]);

    expect(notes).toEqual([
      ["Sold out", false, null],
      ["Only 1 available", true, "₹96,000"],
      ["Price updated from ₹50,000", true, "₹96,000"],
      ["No longer available", false, null],
    ]);
  });

  it("rejects an answer that breaks the contract instead of guessing", () => {
    expect(() =>
      toBag(apiCart([apiLine({ unitPrice: { currency: "USD", amountPaise: 1 } })])),
    ).toThrow();
    expect(() =>
      toBag(apiCart([apiLine({ lineTotal: { currency: "INR", amountPaise: 0.5 } })])),
    ).toThrow();
    expect(() => toBag(apiCart([apiLine({ sku: "../etc" })]))).toThrow();
    expect(() =>
      toBag(apiCart([apiLine({ product: { name: "x", slug: "A B", productType: "standard" } })])),
    ).toThrow();
    expect(() => toBag(null)).toThrow();
  });

  it("reads the bag count from its cookie, and ignores anything that is not a small number", () => {
    const count = (cookie: string) => bagCountCookie(browser("http://shop.test/", cookie));
    expect(count("cc_bag=3")).toBe(3);
    expect(count("theme=dark; __Host-cc_bag=12; x=1")).toBe(12);
    expect(count("cc_bag=0")).toBe(0);
    for (const bad of [
      "cc_bag=",
      "cc_bag=-1",
      "cc_bag=1e9",
      "cc_bag=12345",
      "cc_bag=<b>",
      "other=3",
    ]) {
      expect(count(bad), bad).toBeNull();
    }
    expect(bagCountCookie(new Request("http://shop.test/"))).toBeNull();
    expect(itemCount(1)).toBe("1 item");
    expect(itemCount(3)).toBe("3 items");
  });
});

describe("the header's bag count", () => {
  const load = async (cookie?: string) => {
    const result = (await rootLoader({
      request: browser("http://shop.test/shop", cookie),
      params: {},
      context: new RouterContextProvider(),
    } as unknown as Parameters<typeof rootLoader>[0])) as unknown as
      | { origin: string; bagCount: number }
      | { data: { origin: string; bagCount: number }; init: { headers: Headers } | null };
    return "data" in result
      ? { ...result.data, cookies: result.init?.headers.getSetCookie() ?? [] }
      : { ...result, cookies: [] as string[] };
  };

  it("costs no API request on ordinary pages: it is read from a cookie", async () => {
    const sent = stubApi(200, { data: apiCart() });

    expect(await load()).toMatchObject({ bagCount: 0 });
    expect(await load("theme=dark")).toMatchObject({ bagCount: 0 });
    expect(await load("cc_cart=guest; cc_bag=4")).toMatchObject({ bagCount: 4 });
    expect(await load("cc_session=abc; cc_bag=0")).toMatchObject({ bagCount: 0 });
    // A count with no session or guest bag behind it is still only a number.
    expect(await load("cc_bag=7")).toMatchObject({ bagCount: 7 });
    expect(sent).toEqual([]);
  });

  it("looks the bag up once when a session or guest bag has no count yet, and sets the cookie", async () => {
    const sent = stubApi(200, { data: apiCart() }, ["cc_bag=2; Path=/; HttpOnly; SameSite=Lax"]);
    const result = await load("cc_session=abc");

    expect(result.bagCount).toBe(2);
    expect(result.cookies).toEqual(["cc_bag=2; Path=/; HttpOnly; SameSite=Lax"]);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.method).toBe("GET");
  });

  it("prefers a count left by an action in the same request over the request's older cookie", async () => {
    // A form sent without JavaScript: the action and this loader share one request.
    const sent = stubApi(200, { data: apiCart() });
    const context = new RouterContextProvider();
    context.set(freshBagCount, 5);
    const result = (await rootLoader({
      request: browser("http://shop.test/cart", "cc_cart=guest; cc_bag=4"),
      params: {},
      context,
    } as unknown as Parameters<typeof rootLoader>[0])) as { bagCount: number };

    expect(result.bagCount).toBe(5);
    expect(sent).toEqual([]);
  });

  it("shows an empty bag, not an error page, when that lookup fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", () => Promise.reject(new Error("down")));
    expect(await load("cc_session=abc")).toMatchObject({ bagCount: 0 });
  });

  it("is read again after a form is submitted, and not for ordinary navigation", () => {
    const args = (formMethod?: string) =>
      ({ formMethod }) as Parameters<typeof rootShouldRevalidate>[0];
    expect(rootShouldRevalidate(args())).toBe(false);
    expect(rootShouldRevalidate(args("GET"))).toBe(false);
    expect(rootShouldRevalidate(args("POST"))).toBe(true);
  });

  const header = (bagCount: number, path = "/shop"): string => {
    const Stub = createRoutesStub([
      {
        id: "root",
        path: "/",
        Component: SiteHeader,
        children: [{ path: "*", Component: () => null }],
      },
    ]);
    return renderToString(
      <Stub
        initialEntries={[path]}
        hydrationData={{ loaderData: { root: { origin: "http://shop.test", bagCount } } }}
      />,
    );
  };
  const bagLink = (html: string) =>
    /<a[^>]*data-testid="bag-link"[^>]*>.*?<\/a>/.exec(html)?.[0] ?? "";

  it("is a link to /cart that says how many pieces it holds", () => {
    const empty = bagLink(header(0));
    expect(empty).toContain('href="/cart"');
    expect(empty).toContain('aria-label="Bag, empty"');
    expect(empty).not.toContain('data-testid="bag-count"');

    expect(bagLink(header(1))).toContain('aria-label="Bag, 1 item"');
    const three = bagLink(header(3));
    expect(three).toContain('aria-label="Bag, 3 items"');
    expect(/data-testid="bag-count"[^>]*>([^<]*)</.exec(three)?.[1]).toBe("3");
    expect(bagLink(header(150))).toMatch(/data-testid="bag-count"[^>]*>99\+</);
    expect(bagLink(header(2, "/cart"))).toContain('aria-current="page"');
  });

  it("keeps the count out of the layout, so the header never changes size", () => {
    const count = /<span[^>]*data-testid="bag-count"[^>]*>/.exec(header(20))?.[0] ?? "";
    expect(count).toMatch(/class="[^"]*\babsolute\b/);
    expect(count).toContain('aria-hidden="true"');
    // The control is the same fixed 44px square with or without a count.
    const classOf = (html: string) => /class="([^"]*)"/.exec(bagLink(html))?.[1];
    expect(classOf(header(0))).toBe(classOf(header(20)));
    expect(classOf(header(0))).toMatch(/\bsize-11\b/);
  });

  it("shows search and bag on phones, and the account in the menu", () => {
    const html = header(0);
    const account = [...html.matchAll(/<a[^>]*href="\/account"[^>]*>/g)].map((match) => match[0]);
    // One in the bar (tablet and up), one in the mobile menu.
    expect(account).toHaveLength(2);
    expect(account.filter((link) => /\bmax-md:hidden\b/.test(link))).toHaveLength(1);
    expect(html).toMatch(/<button[^>]*popovertarget="site-search"[^>]*aria-label="Search"/i);
    expect(/class="([^"]*)"/.exec(bagLink(html))?.[1]).not.toMatch(/\bhidden\b/);
  });
});

describe("/cart, server-rendered", () => {
  const render = (bag: Bag | null, actionData?: BagActionResult): string => {
    const Stub = createRoutesStub([{ id: "page", path: "/cart", Component: Cart }]);
    return renderToString(
      <Stub
        initialEntries={["/cart"]}
        hydrationData={{
          loaderData: { page: { bag } },
          ...(actionData === undefined ? {} : { actionData: { page: actionData } }),
        }}
      />,
    );
  };
  const twoLines = toBag(
    apiCart(
      [
        apiLine(),
        apiLine({
          id: OTHER,
          sku: "SYN-OOAK-0001",
          product: {
            name: "Synthetic One of a Kind (test fixture)",
            slug: "synthetic-one-of-a-kind",
            productType: "one_of_a_kind",
          },
          color: "Madder",
          size: { shape: "rectangle", widthMm: 2470, lengthMm: 3390 },
          quantity: 1,
          maxQuantity: 1,
          unitPrice: { currency: "INR", amountPaise: 42_500_000 },
          lineTotal: { currency: "INR", amountPaise: 42_500_000 },
        }),
      ],
      { count: 3, subtotal: { currency: "INR", amountPaise: 52_100_000 } },
    ),
  );

  it("lists each piece with its size, colour, quantity and price, and one clear subtotal", () => {
    const html = render(twoLines);
    const words = text(html);

    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(words).toContain("Your bag");
    expect(words).toContain("3 items");
    expect(words).toContain("Synthetic Plain Weave (test fixture)");
    expect(words).toContain("Chalk · 120 × 180 cm · ₹48,000 each");
    expect(words).toContain("₹96,000");
    expect(words).toContain("Madder · 247 × 339 cm");
    expect(words).toContain("One of a kind");
    expect(html).toContain(
      'href="/products/synthetic-plain-weave?variant=SYN-PLAIN-CHALK-120X180"',
    );
    expect(/data-testid="subtotal"[^>]*>([^<]*)</.exec(html)?.[1]).toBe("₹5,21,000");
    expect(words).toContain("Subtotal");
    expect(words).not.toMatch(/\btotal\b(?<!Subtotal)/i);
  });

  it("changes quantities and removes lines with plain forms that need no JavaScript", () => {
    const html = render(twoLines);
    const forms = [...html.matchAll(/<form[^>]*>.*?<\/form>/g)].map((match) => match[0]);

    // One quantity form (the one-of-a-kind piece has none) and two remove forms.
    expect(forms).toHaveLength(3);
    for (const form of forms)
      expect(form).toMatch(
        /<form[^>]*method="post"[^>]*action="\/cart"|<form[^>]*action="\/cart"[^>]*method="post"/,
      );
    const quantity = forms.find((form) => form.includes('value="update"')) ?? "";
    expect(quantity).toContain(`name="itemId" value="${ITEM}"`);
    const buttons = [...quantity.matchAll(/<button[^>]*>/g)].map((match) => match[0]);
    expect(buttons).toHaveLength(2);
    for (const button of buttons) expect(button).toContain('name="quantity"');
    expect(buttons[0]).toContain('value="1"');
    expect(buttons[0]).toContain(
      'aria-label="Decrease quantity of Synthetic Plain Weave (test fixture)"',
    );
    expect(buttons[1]).toContain('value="3"');
    expect(buttons[1]).toContain(
      'aria-label="Increase quantity of Synthetic Plain Weave (test fixture)"',
    );
    expect(text(quantity)).toContain("Quantity 2");
    expect(forms.filter((form) => form.includes('value="remove"'))).toHaveLength(2);
    expect(html).toContain(
      'aria-label="Remove Synthetic One of a Kind (test fixture) from your bag"',
    );
    // No price, cart or customer field is ever part of a form.
    expect(html).not.toMatch(/name="(price|unitPrice|amount|cartId|customerId|sku)"/i);
  });

  it("stops the quantity at what can be bought, and at one", () => {
    const atLimit = render(toBag(apiCart([apiLine({ quantity: 4, maxQuantity: 4 })])));
    expect(atLimit).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Increase quantity/);
    expect(atLimit).not.toMatch(/<button[^>]*disabled=""[^>]*aria-label="Decrease quantity/);

    const single = render(toBag(apiCart([apiLine({ quantity: 1 })])));
    expect(single).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Decrease quantity/);
  });

  it("makes a piece that can no longer be bought obvious, and leaves it out of the subtotal's wording", () => {
    const html = render(
      toBag(
        apiCart(
          [
            apiLine({ issue: "sold_out", status: "sold_out", lineTotal: null, maxQuantity: 0 }),
            apiLine({
              id: OTHER,
              quantity: 1,
              lineTotal: { currency: "INR", amountPaise: 4_800_000 },
            }),
          ],
          { hasIssues: true, subtotal: { currency: "INR", amountPaise: 4_800_000 }, count: 3 },
        ),
      ),
    );
    const words = text(html);

    expect(words).toContain("Sold out");
    expect(words).toContain("Unavailable pieces are left out.");
    expect(/data-testid="subtotal"[^>]*>([^<]*)</.exec(html)?.[1]).toBe("₹48,000");
    // The sold-out line can be removed but its quantity cannot be changed.
    expect(html.match(/value="update"/g)).toHaveLength(1);
    expect(html.match(/value="remove"/g)).toHaveLength(2);
  });

  it("shows the outcome of a change beside the line it concerned", () => {
    const html = render(twoLines, { ok: false, message: "Only 2 available.", itemId: ITEM });
    expect(html).toMatch(/<p role="alert"[^>]*>Only 2 available\.<\/p>/);
    expect(html.match(/role="alert"/g)).toHaveLength(1);
  });

  it("has an empty state with one action", () => {
    const html = render(EMPTY_BAG);
    expect(text(html)).toContain("Your bag is empty.");
    expect(html).toMatch(/<a[^>]*href="\/shop"[^>]*>Explore the shop/);
    expect(html).not.toContain("<form");
    expect(html).not.toContain('data-testid="subtotal"');
  });

  it("says so, without losing the page, when the bag cannot be reached", () => {
    const html = render(null);
    expect(html).toMatch(/role="alert"/);
    expect(text(html)).toContain("Your bag is temporarily unavailable.");
    expect(text(html)).not.toContain("Your bag is empty.");
  });

  it("offers no checkout, payment or discount control, and says plainly that checkout is not open", () => {
    const html = render(twoLines);
    const words = text(html);

    expect(words).toContain("Online checkout is not open yet.");
    expect(words).toContain("Pieces are not reserved until you buy.");
    expect(words).toContain("Delivery and taxes are not included.");
    expect(html).not.toMatch(
      /<(button|a)[^>]*>[^<]*(checkout|pay|buy now|place order|coupon|promo)/i,
    );
    expect(html).not.toMatch(/href="[^"]*(checkout|payment)/i);
    expect(words).not.toMatch(/discount|coupon|free delivery|gst/i);
  });

  it("says when thumbnails are demonstration images, and links to the credits", () => {
    const demo: Bag = {
      ...twoLines,
      demonstration: true,
    };
    const html = render(demo);
    expect(text(html)).toContain("Demonstration pieces and images: nothing here is for sale.");
    expect(html).toContain('href="/image-credits"');
    expect(text(render(twoLines))).not.toContain("demonstration");
  });
});
