import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createMemoryMailer } from "../../src/lib/mailer.ts";
import type { IdentityService } from "../../src/modules/identity/identity.service.ts";
import { sha256Hex } from "../../src/modules/identity/secrets.ts";
import {
  createCatalogApp,
  openTestDatabase,
  serve,
  TEST_ORIGIN,
  type RunningApp,
  type TestDatabase,
} from "../support/integration.ts";

interface Reply {
  status: number;
  body: Record<string, unknown> & {
    data?: Record<string, unknown>;
    error?: { code: string; message: string; details?: { path: string; message: string }[] };
  };
  cookies: string[];
  headers: Headers;
}

const PASSWORD = "quiet-linen-harbour-42";
const SESSION = /^cc_session=([A-Za-z0-9_-]{43});/;

describe("customer identity API", () => {
  let db: TestDatabase;
  let app: RunningApp;
  let api: string;
  let identity: IdentityService;
  const mailer = createMemoryMailer();
  let counter = 0;

  /** A fresh address for each test, so tests never share accounts or throttles. */
  const freshEmail = (): string => `Customer.${Date.now()}.${counter++}@Example.IN`;

  async function call(
    method: string,
    path: string,
    {
      body,
      cookie,
      origin = TEST_ORIGIN,
      headers = {},
    }: {
      body?: unknown;
      cookie?: string | null;
      origin?: string | null;
      headers?: Record<string, string>;
    } = {},
  ): Promise<Reply> {
    const response = await fetch(`${api}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(origin === null ? {} : { origin }),
        ...(cookie === undefined || cookie === null ? {} : { cookie: `cc_session=${cookie}` }),
        ...headers,
      },
      ...(body === undefined
        ? {}
        : { body: typeof body === "string" ? body : JSON.stringify(body) }),
    });
    const text = await response.text();
    return {
      status: response.status,
      body: text === "" ? {} : (JSON.parse(text) as Reply["body"]),
      cookies: response.headers.getSetCookie(),
      headers: response.headers,
    };
  }

  const tokenFrom = (reply: Reply): string => {
    const match = reply.cookies.map((cookie) => SESSION.exec(cookie)).find(Boolean);
    if (!match?.[1]) throw new Error(`No session cookie in ${JSON.stringify(reply.cookies)}`);
    return match[1];
  };
  const clears = (reply: Reply): boolean =>
    reply.cookies.some((cookie) => /^cc_session=;.*Max-Age=0/.test(cookie));

  async function register(
    email = freshEmail(),
    password = PASSWORD,
  ): Promise<{ email: string; token: string }> {
    const reply = await call("POST", "/auth/register", { body: { email, password } });
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
    return { email: email.toLowerCase(), token: tokenFrom(reply) };
  }

  async function signIn(email: string, password = PASSWORD, cookie?: string): Promise<Reply> {
    return call("POST", "/auth/login", { body: { email, password }, cookie });
  }

  /** The newest link of a kind sent to an address. */
  async function linkFor(email: string, path: string): Promise<string> {
    await identity.settled();
    const message = [...mailer.messages]
      .reverse()
      .find((m) => m.to === email && m.text.includes(path));
    const token = message ? /token=([A-Za-z0-9_-]{43})/.exec(message.text)?.[1] : undefined;
    if (token === undefined) throw new Error(`No ${path} email for ${email}`);
    return token;
  }

  beforeAll(async () => {
    db = await openTestDatabase("identity");
    app = await serve(
      createCatalogApp(db.database, {
        mailer,
        onIdentity: (service) => {
          identity = service;
        },
      }),
    );
    api = `${app.baseUrl}/api/v1`;
  });

  afterAll(async () => {
    await identity.settled();
    await app.close();
    await db.close();
  });

  beforeEach(async () => {
    // Throttles are per address; tests use fresh addresses, but clear any leftovers.
    await db.admin.query("DELETE FROM auth_throttles");
  });

  describe("registration", () => {
    it("creates an account, signs it in with a secure cookie, and returns no secrets", async () => {
      const email = freshEmail();
      const reply = await call("POST", "/auth/register", {
        body: { email: `  ${email}  `, password: PASSWORD, name: "  Asha  " },
      });

      expect(reply.status).toBe(201);
      const customer = reply.body.data?.customer as Record<string, unknown>;
      // Exactly these four fields: no ID, status, hash or token.
      expect(Object.keys(customer).sort()).toEqual([
        "email",
        "emailVerified",
        "memberSince",
        "name",
      ]);
      expect(customer).toMatchObject({
        email: email.toLowerCase(),
        name: "Asha",
        emailVerified: false,
      });
      expect(Number.isNaN(Date.parse(String(customer.memberSince)))).toBe(false);
      const [cookie] = reply.cookies;
      expect(cookie).toMatch(SESSION);
      // About 30 days, counted from the database's own expiry time.
      expect(cookie).toMatch(
        /; Path=\/; HttpOnly; SameSite=Lax; Max-Age=(259199\d|2592000); Expires=/,
      );
      expect(cookie).not.toMatch(/Domain=/i);
      expect(reply.headers.get("cache-control")).toBe("no-store");
      expect(JSON.stringify(reply.body)).not.toMatch(/password|hash|token|"id"/i);
    });

    it("stores an Argon2id hash and a SHA-256 of the session token, never either secret", async () => {
      const { email, token } = await register();
      const { rows } = await db.admin.query<{ password_hash: string; token_hash: string }>(
        `SELECT cr.password_hash, s.token_hash FROM customers c
         JOIN customer_credentials cr ON cr.customer_id = c.id
         JOIN customer_sessions s ON s.customer_id = c.id WHERE c.email = $1`,
        [email],
      );

      expect(rows[0]?.password_hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
      expect(rows[0]?.password_hash).not.toContain(PASSWORD);
      expect(rows[0]?.token_hash).toBe(sha256Hex(token));
      const dump = await db.admin.query(
        "SELECT row_to_json(s)::text AS row FROM customer_sessions s",
      );
      expect(dump.rows.map((row: { row: string }) => row.row).join()).not.toContain(token);
    });

    it("rejects invalid input with field-level reasons", async () => {
      const email = freshEmail();
      const cases: [unknown, string, RegExp][] = [
        [{ email: "not-an-email", password: PASSWORD }, "email", /valid email/],
        [{ email, password: "short-pass" }, "password", /at least 12/],
        [{ email, password: "password1234" }, "password", /too common/],
        [{ email, password: "aaaaaaaaaaaaaaa" }, "password", /too common/],
        [
          { email, password: `${email.split("@")[0]?.toLowerCase() ?? ""}-2024` },
          "password",
          /email address/,
        ],
        [{ email, password: "x".repeat(129) }, "password", /at most 128/],
        [{ email, password: PASSWORD, status: "active" }, "(request)", /Unrecognized key/i],
        [{ email, password: PASSWORD, name: "n".repeat(81) }, "name", /80/],
      ];
      for (const [body, path, message] of cases) {
        const reply = await call("POST", "/auth/register", { body });
        expect(reply.status, JSON.stringify(body)).toBe(400);
        const detail = reply.body.error?.details?.find((d) => d.path === path);
        expect(detail?.message, JSON.stringify(reply.body)).toMatch(message);
        expect(reply.cookies).toEqual([]);
      }
    });

    it("refuses a second account for the same address, whatever its capitalisation", async () => {
      const { email } = await register();
      const reply = await call("POST", "/auth/register", {
        body: { email: email.toUpperCase(), password: "another-long-passphrase" },
      });

      expect(reply.status).toBe(409);
      expect(reply.body.error?.code).toBe("EMAIL_TAKEN");
      expect(reply.cookies).toEqual([]);
    });

    it("sends a verification link, storing only its hash", async () => {
      const { email } = await register();
      const token = await linkFor(email, "/account/verify-email");

      const { rows } = await db.admin.query<{ token_hash: string }>(
        `SELECT t.token_hash FROM customer_tokens t JOIN customers c ON c.id = t.customer_id
         WHERE c.email = $1 AND t.purpose = 'email_verification'`,
        [email],
      );
      expect(rows.map((row) => row.token_hash)).toEqual([sha256Hex(token)]);
    });
  });

  describe("sign-in", () => {
    it("issues a new session for correct credentials", async () => {
      const { email, token: first } = await register();
      const reply = await signIn(email.toUpperCase());

      expect(reply.status).toBe(200);
      expect(tokenFrom(reply)).not.toBe(first);
      // Both sessions are live: concurrent sessions are allowed.
      expect((await call("GET", "/auth/session", { cookie: first })).status).toBe(200);
      expect((await call("GET", "/auth/session", { cookie: tokenFrom(reply) })).status).toBe(200);
    });

    it("answers a wrong password and an unknown address identically", async () => {
      const { email } = await register();
      const wrong = await signIn(email, "not-the-password-at-all");
      const unknown = await signIn(freshEmail());

      expect(wrong.status).toBe(401);
      expect(unknown.status).toBe(401);
      expect(wrong.body).toMatchObject({
        error: { code: "INVALID_CREDENTIALS", message: "Email or password is incorrect." },
      });
      expect({ ...unknown.body.error, requestId: "" }).toEqual({
        ...wrong.body.error,
        requestId: "",
      });
      expect(wrong.cookies).toEqual([]);
    });

    it("never upgrades a session the browser already had (no fixation)", async () => {
      const { email, token: planted } = await register();
      const reply = await signIn(email, PASSWORD, planted);
      const fresh = tokenFrom(reply);

      expect(fresh).not.toBe(planted);
      expect((await call("GET", "/auth/session", { cookie: planted })).status).toBe(401);
      expect((await call("GET", "/auth/session", { cookie: fresh })).status).toBe(200);

      // A value the attacker invented is simply ignored.
      const invented = "A".repeat(43);
      expect(tokenFrom(await signIn(email, PASSWORD, invented))).not.toBe(invented);
    });

    it("blocks an address after five failures, for existing and unknown addresses alike", async () => {
      const { email } = await register();
      const unknown = freshEmail();
      for (const address of [email, unknown]) {
        for (let attempt = 1; attempt <= 5; attempt++) {
          expect((await signIn(address, "wrong-password-guess")).status).toBe(401);
        }
        const blocked = await signIn(address, PASSWORD);
        expect(blocked.status).toBe(429);
        expect(blocked.body.error?.code).toBe("TOO_MANY_ATTEMPTS");
        expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(800);
      }

      // Once the block lapses, the right password works and the count starts again.
      await db.admin.query("UPDATE auth_throttles SET blocked_until = now() - interval '1 second'");
      expect((await signIn(email)).status).toBe(200);
      const { rows } = await db.admin.query(
        "SELECT 1 FROM auth_throttles WHERE key LIKE 'sign-in:address:%' AND attempts >= 5 AND blocked_until > now()",
      );
      expect(rows).toEqual([]);
    });

    it("refuses disabled accounts with the same answer, and ends their sessions", async () => {
      const { email, token } = await register();
      await db.admin.query("UPDATE customers SET status = 'disabled' WHERE email = $1", [email]);

      expect((await signIn(email)).body.error?.code).toBe("INVALID_CREDENTIALS");
      expect((await call("GET", "/auth/session", { cookie: token })).status).toBe(401);
    });

    it("keeps a closed account closed", async () => {
      const { email } = await register();
      await db.admin.query("UPDATE customers SET status = 'closed' WHERE email = $1", [email]);

      await expect(
        db.admin.query("UPDATE customers SET status = 'active' WHERE email = $1", [email]),
      ).rejects.toMatchObject({ code: "23514" });
    });
  });

  describe("sessions", () => {
    it("describes the session, and answers 401 without one", async () => {
      const { email, token } = await register();
      const reply = await call("GET", "/auth/session", { cookie: token });

      expect(reply.status).toBe(200);
      expect(reply.body.data).toMatchObject({ customer: { email } });
      const session = reply.body.data?.session as { expiresAt: string; signedInAt: string };
      expect(Date.parse(session.expiresAt)).toBeGreaterThan(Date.parse(session.signedInAt));
      const none = await call("GET", "/auth/session");
      expect(none.status).toBe(401);
      expect(none.body.error?.code).toBe("UNAUTHENTICATED");
      expect(clears(none)).toBe(false);
    });

    it("clears a cookie that no longer works", async () => {
      for (const value of ["garbage", "B".repeat(43)]) {
        const reply = await call("GET", "/auth/session", { cookie: value });
        expect(reply.status).toBe(401);
        expect(clears(reply)).toBe(true);
      }
    });

    it("expires after 7 idle days and after 30 days in all", async () => {
      const idle = await register();
      const old = await register();
      await db.admin.query(
        "UPDATE customer_sessions SET last_seen_at = now() - interval '7 days 1 minute' WHERE token_hash = $1",
        [sha256Hex(idle.token)],
      );
      await db.admin.query(
        `UPDATE customer_sessions SET created_at = now() - interval '31 days', last_seen_at = now(),
           expires_at = now() - interval '1 minute' WHERE token_hash = $1`,
        [sha256Hex(old.token)],
      );

      for (const token of [idle.token, old.token]) {
        const reply = await call("GET", "/auth/session", { cookie: token });
        expect(reply.status).toBe(401);
        expect(clears(reply)).toBe(true);
      }
    });

    it("refreshes the idle timer when used, at most every few minutes", async () => {
      const { token } = await register();
      await db.admin.query(
        "UPDATE customer_sessions SET last_seen_at = now() - interval '6 days' WHERE token_hash = $1",
        [sha256Hex(token)],
      );
      await call("GET", "/auth/session", { cookie: token });

      const { rows } = await db.admin.query<{ fresh: boolean }>(
        "SELECT last_seen_at > now() - interval '1 minute' AS fresh FROM customer_sessions WHERE token_hash = $1",
        [sha256Hex(token)],
      );
      expect(rows[0]?.fresh).toBe(true);
    });

    it("signs out: the session ends server-side, the cookie is cleared, and repeating is harmless", async () => {
      const { token } = await register();
      const first = await call("POST", "/auth/logout", { cookie: token, body: {} });

      expect(first.status).toBe(204);
      expect(clears(first)).toBe(true);
      expect((await call("GET", "/auth/session", { cookie: token })).status).toBe(401);
      expect((await call("POST", "/auth/logout", { cookie: token, body: {} })).status).toBe(204);
      expect((await call("POST", "/auth/logout", { body: {} })).status).toBe(204);
    });

    it("allows ten concurrent sessions and signs out the oldest beyond that", async () => {
      const { email, token: oldest } = await register();
      const tokens = [oldest];
      for (let n = 0; n < 10; n++) tokens.push(tokenFrom(await signIn(email)));

      expect((await call("GET", "/auth/session", { cookie: oldest })).status).toBe(401);
      const profile = await call("GET", "/account/profile", { cookie: tokens.at(-1) });
      expect(profile.body.data?.liveSessions).toBe(10);
    });

    it("signs out every other device on request", async () => {
      const { email, token: here } = await register();
      const elsewhere = tokenFrom(await signIn(email));
      const reply = await call("POST", "/account/sessions/sign-out-others", {
        cookie: here,
        body: {},
      });

      expect(reply.body.data).toEqual({ signedOut: 1 });
      expect((await call("GET", "/auth/session", { cookie: elsewhere })).status).toBe(401);
      expect((await call("GET", "/auth/session", { cookie: here })).status).toBe(200);
    });
  });

  describe("cross-site request protection", () => {
    it("refuses state changes without an allowed Origin, cross-site, or not as JSON", async () => {
      const { email } = await register();
      const body = { email, password: PASSWORD };
      const refused = [
        await call("POST", "/auth/login", { body, origin: null }),
        await call("POST", "/auth/login", { body, origin: "https://evil.example" }),
        await call("POST", "/auth/login", { body, origin: `${TEST_ORIGIN}.evil.example` }),
        await call("POST", "/auth/login", { body, headers: { "sec-fetch-site": "cross-site" } }),
      ];
      for (const reply of refused) {
        expect(reply.status).toBe(403);
        expect(reply.body.error?.code).toBe("FORBIDDEN_ORIGIN");
        expect(reply.cookies).toEqual([]);
      }

      const form = await fetch(`${api}/auth/login`, {
        method: "POST",
        headers: { origin: TEST_ORIGIN, "content-type": "application/x-www-form-urlencoded" },
        body: `email=${encodeURIComponent(email)}&password=${PASSWORD}`,
      });
      expect(form.status).toBe(415);
    });

    it("refuses oversized bodies before reading them", async () => {
      const reply = await call("POST", "/auth/login", {
        body: JSON.stringify({ email: "a@b.in", password: "x".repeat(9000) }),
      });
      expect(reply.status).toBe(413);
    });
  });

  describe("account profile", () => {
    it("shows and updates only the signed-in customer's own profile", async () => {
      const a = await register();
      const b = await register();

      const updated = await call("PATCH", "/account/profile", {
        cookie: a.token,
        body: { name: "Meera" },
      });
      expect(updated.body.data?.customer).toMatchObject({ email: a.email, name: "Meera" });

      // Nothing in a request can name another account.
      for (const body of [
        { name: "X", email: b.email },
        { name: "X", id: "00000000-0000-0000-0000-000000000000" },
      ]) {
        expect((await call("PATCH", "/account/profile", { cookie: a.token, body })).status).toBe(
          400,
        );
      }
      const bProfile = await call("GET", "/account/profile", { cookie: b.token });
      expect(bProfile.body.data?.customer).toMatchObject({ email: b.email, name: null });

      expect(
        (await call("PATCH", "/account/profile", { cookie: a.token, body: { name: null } })).body
          .data?.customer,
      ).toMatchObject({ name: null });
      expect((await call("GET", "/account/profile")).status).toBe(401);
      expect((await call("PATCH", "/account/profile", { body: { name: "Y" } })).status).toBe(401);
    });
  });

  describe("password change", () => {
    it("requires the current password, rotates this session and ends every other", async () => {
      const { email, token: here } = await register();
      const elsewhere = tokenFrom(await signIn(email));
      const newPassword = "terrace-stone-ember-77";

      const wrong = await call("POST", "/account/password", {
        cookie: here,
        body: { currentPassword: "not-my-password-1", newPassword },
      });
      expect(wrong.status).toBe(400);
      expect(wrong.body.error?.details?.[0]?.path).toBe("currentPassword");

      const changed = await call("POST", "/account/password", {
        cookie: here,
        body: { currentPassword: PASSWORD, newPassword },
      });
      expect(changed.status).toBe(200);
      const rotated = tokenFrom(changed);
      expect(rotated).not.toBe(here);
      expect((await call("GET", "/auth/session", { cookie: here })).status).toBe(401);
      expect((await call("GET", "/auth/session", { cookie: elsewhere })).status).toBe(401);
      expect((await call("GET", "/auth/session", { cookie: rotated })).status).toBe(200);
      expect((await signIn(email)).status).toBe(401);
      expect((await signIn(email, newPassword)).status).toBe(200);
    });
  });

  describe("email verification", () => {
    it("verifies once with the emailed link, and refuses reuse, garbage and expiry", async () => {
      const { email, token } = await register();
      const link = await linkFor(email, "/account/verify-email");

      expect(
        (await call("POST", "/auth/email-verification/confirm", { body: { token: link } })).status,
      ).toBe(200);
      const profile = await call("GET", "/account/profile", { cookie: token });
      expect(profile.body.data?.customer).toMatchObject({ emailVerified: true });
      for (const bad of [link, "C".repeat(43)]) {
        const reply = await call("POST", "/auth/email-verification/confirm", {
          body: { token: bad },
        });
        expect(reply.status).toBe(400);
        expect(reply.body.error?.code).toBe("INVALID_TOKEN");
      }
      expect(
        (await call("POST", "/auth/email-verification/confirm", { body: { token: "short" } }))
          .status,
      ).toBe(400);

      const other = await register();
      const otherLink = await linkFor(other.email, "/account/verify-email");
      await db.admin.query(
        "UPDATE customer_tokens SET created_at = now() - interval '2 days', expires_at = now() - interval '1 day' WHERE token_hash = $1",
        [sha256Hex(otherLink)],
      );
      expect(
        (await call("POST", "/auth/email-verification/confirm", { body: { token: otherLink } }))
          .status,
      ).toBe(400);
    });

    it("resends a link, retiring the old one, and limits resends", async () => {
      const { email, token } = await register();
      const first = await linkFor(email, "/account/verify-email");
      expect(
        (await call("POST", "/auth/email-verification", { cookie: token, body: {} })).status,
      ).toBe(202);
      const second = await linkFor(email, "/account/verify-email");

      expect(second).not.toBe(first);
      expect(
        (await call("POST", "/auth/email-verification/confirm", { body: { token: first } })).status,
      ).toBe(400);
      for (let n = 0; n < 2; n++)
        await call("POST", "/auth/email-verification", { cookie: token, body: {} });
      expect(
        (await call("POST", "/auth/email-verification", { cookie: token, body: {} })).status,
      ).toBe(429);
    });
  });

  describe("password reset", () => {
    it("answers the same for registered and unknown addresses, and emails only the account", async () => {
      const { email } = await register();
      const unknown = freshEmail().toLowerCase();
      const known = await call("POST", "/auth/password-reset", { body: { email } });
      const missing = await call("POST", "/auth/password-reset", { body: { email: unknown } });

      expect(known.status).toBe(202);
      expect(missing.status).toBe(202);
      expect(known.body).toEqual(missing.body);
      await identity.settled();
      expect(mailer.messages.some((m) => m.to === unknown)).toBe(false);
      expect(await linkFor(email, "/account/reset-password")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    });

    it("sets a new password once, keeping the link through a refused password, and ends all sessions", async () => {
      const { email, token: session } = await register();
      await call("POST", "/auth/password-reset", { body: { email } });
      const link = await linkFor(email, "/account/reset-password");

      const weak = await call("POST", "/auth/password-reset/confirm", {
        body: { token: link, password: "short" },
      });
      expect(weak.status).toBe(400);

      const newPassword = "monsoon-courtyard-lattice";
      const done = await call("POST", "/auth/password-reset/confirm", {
        body: { token: link, password: newPassword },
      });
      expect(done.status).toBe(200);
      expect((await call("GET", "/auth/session", { cookie: session })).status).toBe(401);
      expect(
        (
          await call("POST", "/auth/password-reset/confirm", {
            body: { token: link, password: newPassword },
          })
        ).status,
      ).toBe(400);
      expect((await signIn(email, PASSWORD)).status).toBe(401);
      const signedIn = await signIn(email, newPassword);
      expect(signedIn.status).toBe(200);
      // The reset proved control of the inbox.
      expect(
        (await call("GET", "/account/profile", { cookie: tokenFrom(signedIn) })).body.data
          ?.customer,
      ).toMatchObject({ emailVerified: true });
    });

    it("does not accept a verification link as a reset link", async () => {
      const { email } = await register();
      const verification = await linkFor(email, "/account/verify-email");
      const reply = await call("POST", "/auth/password-reset/confirm", {
        body: { token: verification, password: "monsoon-courtyard-lattice" },
      });
      expect(reply.status).toBe(400);
    });

    it("stops emailing an address after three requests an hour, without saying so", async () => {
      const { email } = await register();
      for (let n = 0; n < 5; n++) {
        expect((await call("POST", "/auth/password-reset", { body: { email } })).status).toBe(202);
      }
      await identity.settled();
      expect(
        mailer.messages.filter((m) => m.to === email && m.subject === "Reset your password"),
      ).toHaveLength(3);
    });
  });

  it("records security events without secrets", async () => {
    const { email, token } = await register();
    await signIn(email, "wrong-password-guess");
    await call("POST", "/auth/logout", { cookie: token, body: {} });

    const { rows } = await db.admin.query<{ type: string; details: unknown }>(
      `SELECT e.type, e.details FROM customer_security_events e JOIN customers c ON c.id = e.customer_id
       WHERE c.email = $1 ORDER BY e.created_at, e.id`,
      [email],
    );
    expect(rows.map((row) => row.type)).toEqual(
      expect.arrayContaining(["registered", "signed_in", "sign_in_failed", "signed_out"]),
    );
    const all = await db.admin.query("SELECT details::text AS d FROM customer_security_events");
    const text = all.rows.map((row: { d: string }) => row.d).join(" ");
    expect(text).not.toContain(PASSWORD);
    expect(text).not.toContain(token);
    expect(text).not.toContain("@");
  });
});
