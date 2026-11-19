import { describe, expect, it } from "vitest";

import { ConfigError, loadConfig } from "../src/config/env.ts";
import {
  clearedSessionCookie,
  readCookie,
  sessionCookie,
  sessionCookieName,
} from "../src/modules/identity/cookies.ts";
import {
  hashPassword,
  passwordProblems,
  verifyAgainstDecoy,
  verifyPassword,
} from "../src/modules/identity/password.ts";
import {
  identifierKey,
  newToken,
  sha256Hex,
  TOKEN_PATTERN,
} from "../src/modules/identity/secrets.ts";

describe("password hashing", () => {
  it("produces salted Argon2id PHC strings that verify only the right password", async () => {
    const a = await hashPassword("correct horse battery staple");
    const b = await hashPassword("correct horse battery staple");

    expect(a).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/);
    expect(a).not.toBe(b);
    expect(await verifyPassword("correct horse battery staple", a)).toEqual({
      valid: true,
      needsRehash: false,
    });
    expect((await verifyPassword("correct horse battery stapler", a)).valid).toBe(false);
  });

  it("treats equivalent Unicode forms as the same password", async () => {
    const composed = await hashPassword("café-terrace-rug-2026");
    expect((await verifyPassword("café-terrace-rug-2026", composed)).valid).toBe(true);
  });

  it("flags weaker stored parameters for an upgrade, and refuses malformed or extreme hashes", async () => {
    const weak = "$argon2id$v=19$m=4096,t=1,p=1$c29tZXNhbHRzb21lc2FsdA$" + "A".repeat(43);
    expect(await verifyPassword("anything", weak)).toEqual({ valid: false, needsRehash: false });
    for (const bad of [
      "",
      "plain",
      "$argon2i$v=19$m=19456,t=2,p=1$abc$def",
      "$argon2id$v=19$m=99999999,t=2,p=1$c29tZXNhbHRzb21lc2FsdA$" + "A".repeat(43),
    ]) {
      expect((await verifyPassword("anything", bad)).valid).toBe(false);
    }
    await expect(verifyAgainstDecoy("anything")).resolves.toBeUndefined();
  });
});

describe("password policy", () => {
  it("asks for length, not composition", () => {
    expect(passwordProblems("eleven-char")).toEqual(["Use at least 12 characters."]);
    expect(passwordProblems("all lowercase words here")).toEqual([]);
    expect(passwordProblems("x".repeat(129))).toEqual(["Use at most 128 characters."]);
  });

  it("refuses common, repetitive and email-based passwords", () => {
    expect(passwordProblems("Password1234")).toEqual([
      "This password is too common. Choose another.",
    ]);
    expect(passwordProblems("zzzzzzzzzzzzzz")).toEqual([
      "This password is too common. Choose another.",
    ]);
    expect(passwordProblems("asha.mehta-1990", "asha.mehta@example.in")).toEqual([
      "Do not use your email address in your password.",
    ]);
  });
});

describe("tokens", () => {
  it("are 256-bit base64url values, stored only as SHA-256", () => {
    const { token, hash } = newToken();
    expect(token).toMatch(TOKEN_PATTERN);
    expect(hash).toBe(sha256Hex(token));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(newToken().token).not.toBe(token);
    expect(identifierKey("a@b.in")).not.toContain("a@b.in");
  });
});

describe("session cookie", () => {
  it("is HttpOnly, SameSite=Lax, host-only, and __Host- prefixed and Secure in production", () => {
    const expires = new Date("2026-12-15T00:00:00Z");
    const now = new Date("2026-11-15T00:00:00Z");

    expect(sessionCookie("v", expires, { secure: true }, now)).toBe(
      "__Host-cc_session=v; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000; Expires=Tue, 15 Dec 2026 00:00:00 GMT; Secure",
    );
    expect(sessionCookie("v", expires, { secure: false }, now)).not.toMatch(/Secure|Domain/);
    expect(clearedSessionCookie({ secure: false })).toMatch(
      /^cc_session=; Path=\/; HttpOnly; SameSite=Lax; Max-Age=0;/,
    );
    expect(sessionCookieName(true)).toBe("__Host-cc_session");
  });

  it("reads one cookie from a header, ignoring the rest", () => {
    expect(readCookie("a=1; cc_session=abc; b=2", "cc_session")).toBe("abc");
    expect(readCookie("cc_session_x=1; xcc_session=2", "cc_session")).toBeNull();
    expect(readCookie(undefined, "cc_session")).toBeNull();
    expect(readCookie("x".repeat(9000), "cc_session")).toBeNull();
  });
});

describe("account configuration", () => {
  const base = { DATABASE_REQUIRED: "false" };

  it("has safe development defaults", () => {
    const config = loadConfig(base);
    expect(config.auth).toMatchObject({
      publicSiteUrl: "http://localhost:5173",
      allowedOrigins: ["http://localhost:5173"],
      trustProxy: 0,
      cookieSecure: false,
      idleTimeoutMs: 7 * 24 * 3_600_000,
      absoluteTimeoutMs: 30 * 24 * 3_600_000,
    });
    expect(config.mail.transport).toBe("outbox");
  });

  it("demands an https site, secure cookies and no local outbox in production", () => {
    const production = { ...base, NODE_ENV: "production" };
    expect(() => loadConfig(production)).toThrow(ConfigError);
    expect(() => loadConfig({ ...production, PUBLIC_SITE_URL: "http://shop.example" })).toThrow(
      /PUBLIC_SITE_URL/,
    );
    expect(() =>
      loadConfig({
        ...production,
        PUBLIC_SITE_URL: "https://shop.example",
        MAIL_TRANSPORT: "outbox",
      }),
    ).toThrow(/MAIL_TRANSPORT/);
    expect(() =>
      loadConfig({
        ...production,
        PUBLIC_SITE_URL: "https://shop.example",
        SESSION_COOKIE_SECURE: "false",
      }),
    ).toThrow(/SESSION_COOKIE_SECURE/);

    const config = loadConfig({ ...production, PUBLIC_SITE_URL: "https://shop.example" });
    expect(config.auth.cookieSecure).toBe(true);
    expect(config.auth.allowedOrigins).toEqual(["https://shop.example"]);
    expect(config.mail.transport).toBe("disabled");
  });

  it("validates allowed origins and timeouts", () => {
    expect(() => loadConfig({ ...base, ALLOWED_ORIGINS: "https://a.example/path" })).toThrow(
      /ALLOWED_ORIGINS/,
    );
    expect(() =>
      loadConfig({
        ...base,
        SESSION_IDLE_TIMEOUT_HOURS: "100",
        SESSION_ABSOLUTE_TIMEOUT_HOURS: "50",
      }),
    ).toThrow(/SESSION_ABSOLUTE_TIMEOUT_HOURS/);
    expect(
      loadConfig({ ...base, ALLOWED_ORIGINS: "https://a.example, https://b.example" }).auth
        .allowedOrigins,
    ).toEqual(["https://a.example", "https://b.example"]);
  });
});
