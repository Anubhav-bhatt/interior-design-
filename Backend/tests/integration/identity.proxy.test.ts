import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  createCatalogApp,
  openTestDatabase,
  serve,
  TEST_ORIGIN,
  type RunningApp,
  type TestDatabase,
} from "../support/integration.ts";

/*
 * Per-client limits exist only when the client's address is trustworthy, that
 * is when the operator has said how many proxies sit in front of the API.
 * Otherwise an X-Forwarded-For header is just text a client chose.
 */
describe("client-address throttling", () => {
  let db: TestDatabase;
  let trusting: RunningApp;
  let untrusting: RunningApp;

  const attempt = (base: string, n: number, forwardedFor: string) =>
    fetch(`${base}/api/v1/auth/login`, {
      method: "POST",
      headers: {
        origin: TEST_ORIGIN,
        "content-type": "application/json",
        "x-forwarded-for": forwardedFor,
      },
      body: JSON.stringify({
        email: `nobody-${n}-${Date.now()}@example.in`,
        password: "wrong-password-guess",
      }),
    });

  beforeAll(async () => {
    db = await openTestDatabase("proxy");
    trusting = await serve(createCatalogApp(db.database, { trustProxy: 1 }));
    untrusting = await serve(createCatalogApp(db.database));
  });

  afterAll(async () => {
    await trusting.close();
    await untrusting.close();
    await db.close();
  });

  it("limits one client to 50 failures across different addresses when the proxy is trusted", async () => {
    for (let n = 0; n < 50; n++)
      expect((await attempt(trusting.baseUrl, n, "203.0.113.7")).status).toBe(401);
    expect((await attempt(trusting.baseUrl, 51, "203.0.113.7")).status).toBe(429);
    // Another client is unaffected.
    expect((await attempt(trusting.baseUrl, 52, "198.51.100.4")).status).toBe(401);
  });

  it("ignores X-Forwarded-For when no proxy is trusted, so clients cannot choose or share buckets", async () => {
    await db.admin.query("DELETE FROM auth_throttles");
    for (let n = 0; n < 55; n++)
      expect((await attempt(untrusting.baseUrl, n, "203.0.113.7")).status).toBe(401);
    const { rows } = await db.admin.query(
      "SELECT key FROM auth_throttles WHERE key LIKE '%:client:%'",
    );
    expect(rows).toEqual([]);
  });
});
