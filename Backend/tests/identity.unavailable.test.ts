import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../src/app.ts";
import { createDatabase } from "../src/db/database.ts";
import { createIdentityRepository } from "../src/db/repositories/identity.repository.ts";
import { createLogger } from "../src/lib/logger.ts";
import { createMemoryMailer } from "../src/lib/mailer.ts";
import { createIdentityService, DEFAULT_POLICY } from "../src/modules/identity/identity.service.ts";

const SECRET = "s3cret-value";
const ORIGIN = "http://storefront.test";
let server: Server | undefined;
let closeDatabase: (() => Promise<void>) | undefined;

/** The real identity stack, pointed at a port where nothing listens. */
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
  const service = createIdentityService(
    createIdentityRepository(database.orm),
    createMemoryMailer(),
    { ...DEFAULT_POLICY, idleMs: 3_600_000, absoluteMs: 7_200_000, publicSiteUrl: ORIGIN },
    createLogger("silent"),
  );
  const app = createApp({
    logger: createLogger("silent"),
    database,
    databaseRequired: true,
    isShuttingDown: () => false,
    identity: {
      service,
      http: { allowedOrigins: [ORIGIN], cookieSecure: false, trustsProxy: false },
    },
  });
  server = await new Promise<Server>((resolve) => {
    const instance = app.listen(0, "127.0.0.1", () => {
      resolve(instance);
    });
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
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

describe("account endpoints when PostgreSQL is unreachable", () => {
  it.each([
    ["POST", "/auth/login", { email: "a@example.in", password: "quiet-linen-harbour-42" }],
    ["POST", "/auth/register", { email: "a@example.in", password: "quiet-linen-harbour-42" }],
    ["GET", "/auth/session", undefined],
    ["GET", "/account/profile", undefined],
  ] as const)(
    "%s %s answers a controlled 503, never a sign-in or sign-out",
    async (method, path, body) => {
      const api = await serveUnreachable();
      const response = await fetch(`${api}${path}`, {
        method,
        headers: {
          origin: ORIGIN,
          cookie: `cc_session=${"A".repeat(43)}`,
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const text = await response.text();

      expect(response.status).toBe(503);
      expect(response.headers.getSetCookie()).toEqual([]);
      expect(text).not.toMatch(
        new RegExp(`${SECRET}|ECONNREFUSED|127\\.0\\.0\\.1|postgres|argon`, "i"),
      );
    },
  );

  it("answers 503 for every account route when the API has no database", async () => {
    const app = createApp({
      logger: createLogger("silent"),
      database: null,
      databaseRequired: false,
      isShuttingDown: () => false,
    });
    server = await new Promise<Server>((resolve) => {
      const instance = app.listen(0, "127.0.0.1", () => {
        resolve(instance);
      });
    });
    const api = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
    expect((await fetch(`${api}/auth/session`)).status).toBe(503);
    expect((await fetch(`${api}/account/profile`)).status).toBe(503);
  });
});
