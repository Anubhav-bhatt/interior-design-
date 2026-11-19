import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../src/app.ts";
import { createDatabase } from "../src/db/database.ts";
import { createCartRepository } from "../src/db/repositories/cart.repository.ts";
import { createIdentityRepository } from "../src/db/repositories/identity.repository.ts";
import { createLogger } from "../src/lib/logger.ts";
import { createMemoryMailer } from "../src/lib/mailer.ts";
import { cartIdentityHooks } from "../src/modules/cart/cart.router.ts";
import { createCartService } from "../src/modules/cart/cart.service.ts";
import { createIdentityService, DEFAULT_POLICY } from "../src/modules/identity/identity.service.ts";

const SECRET = "s3cret-value";
const ORIGIN = "http://storefront.test";
let server: Server | undefined;
let closeDatabase: (() => Promise<void>) | undefined;

async function listen(app: ReturnType<typeof createApp>): Promise<string> {
  server = await new Promise<Server>((resolve) => {
    const instance = app.listen(0, "127.0.0.1", () => {
      resolve(instance);
    });
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
}

/** The real cart and identity stack, pointed at a port where nothing listens. */
async function serveUnreachable(): Promise<string> {
  const database = createDatabase(
    {
      url: `postgresql://app_user:${SECRET}@127.0.0.1:1/carpet_commerce_test`,
      poolMax: 2,
      connectionTimeoutMs: 300,
      idleTimeoutMs: 1_000,
      queryTimeoutMs: 1_000,
    },
    createLogger("silent"),
  );
  closeDatabase = () => database.close();
  const cart = createCartService(createCartRepository(database.orm));
  const identity = createIdentityService(
    createIdentityRepository(database.orm),
    createMemoryMailer(),
    { ...DEFAULT_POLICY, idleMs: 3_600_000, absoluteMs: 7_200_000, publicSiteUrl: ORIGIN },
    createLogger("silent"),
  );
  return listen(
    createApp({
      logger: createLogger("silent"),
      database,
      databaseRequired: true,
      isShuttingDown: () => false,
      identity: {
        service: identity,
        http: {
          allowedOrigins: [ORIGIN],
          cookieSecure: false,
          trustsProxy: false,
          hooks: cartIdentityHooks(cart, { cookieSecure: false, sessionIdleMs: 3_600_000 }),
        },
      },
      cart: {
        service: cart,
        http: { allowedOrigins: [ORIGIN], cookieSecure: false, sessionIdleMs: 3_600_000 },
      },
    }),
  );
}

afterEach(async () => {
  await new Promise<void>((resolve) => {
    if (server === undefined) {
      resolve();
      return;
    }
    server.close(() => {
      resolve();
    });
    server.closeAllConnections();
    server = undefined;
  });
  await closeDatabase?.();
  closeDatabase = undefined;
});

const ITEM = "018f6b1e-0000-7000-8000-000000000000";

describe("cart endpoints when PostgreSQL is unreachable", () => {
  it.each([
    ["GET", "/cart", undefined],
    ["POST", "/cart/items", { sku: "SYN-PLAIN-CHALK-120X180", quantity: 1 }],
    ["PATCH", `/cart/items/${ITEM}`, { quantity: 2 }],
    ["DELETE", `/cart/items/${ITEM}`, undefined],
  ] as const)(
    "%s %s answers a controlled 503 and changes no cookie",
    async (method, path, body) => {
      const api = await serveUnreachable();
      for (const cookie of [
        `cc_cart=${"A".repeat(43)}`,
        `cc_session=${"A".repeat(43)}; cc_cart=${"B".repeat(43)}`,
      ]) {
        const response = await fetch(`${api}${path}`, {
          method,
          headers: {
            origin: ORIGIN,
            cookie,
            ...(body === undefined ? {} : { "content-type": "application/json" }),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
        const text = await response.text();

        expect(response.status).toBe(503);
        expect(response.headers.getSetCookie()).toEqual([]);
        expect(response.headers.get("cache-control")).toBe("no-store");
        expect(text).not.toMatch(
          new RegExp(`${SECRET}|ECONNREFUSED|127\\.0\\.0\\.1|postgres`, "i"),
        );
      }
    },
  );

  it("shows an empty bag without asking the database when the browser holds no cart or session", async () => {
    const api = await serveUnreachable();
    const response = await fetch(`${api}/cart`);
    expect(response.status).toBe(200);
    expect(((await response.json()) as { data: { count: number } }).data.count).toBe(0);
  });

  it("answers 503 for every cart route when the API has no database", async () => {
    const api = await listen(
      createApp({
        logger: createLogger("silent"),
        database: null,
        databaseRequired: false,
        isShuttingDown: () => false,
      }),
    );
    expect((await fetch(`${api}/cart`)).status).toBe(503);
    const add = await fetch(`${api}/cart/items`, {
      method: "POST",
      headers: { origin: ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({ sku: "SYN-PLAIN-CHALK-120X180", quantity: 1 }),
    });
    expect(add.status).toBe(503);
  });
});
