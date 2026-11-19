import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../src/app.ts";
import { createDatabase } from "../src/db/database.ts";
import { createSearchRepository } from "../src/db/repositories/search.repository.ts";
import { createLogger } from "../src/lib/logger.ts";
import { createSearchService } from "../src/modules/search/search.service.ts";

const SECRET = "s3cret-value";

let server: Server | undefined;
let closeDatabase: (() => Promise<void>) | undefined;

/** The real search stack, pointed at a port where nothing listens. No PostgreSQL needed. */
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
  const app = createApp({
    logger: createLogger("silent"),
    database,
    databaseRequired: true,
    isShuttingDown: () => false,
    search: createSearchService(createSearchRepository(database.orm)),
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

describe("search endpoints when PostgreSQL is unreachable", () => {
  it.each(["/search", "/search?q=wool&material=wool", "/search/suggestions?q=wo"])(
    "GET %s returns a controlled 503, never an empty result",
    async (path) => {
      const api = await serveUnreachable();

      const response = await fetch(`${api}${path}`);
      const text = await response.text();
      const body = JSON.parse(text) as { error: Record<string, string>; data?: unknown };

      expect(response.status).toBe(503);
      expect(body.data).toBeUndefined();
      expect(body.error.code).toBe("SERVICE_UNAVAILABLE");
      expect(text).not.toMatch(
        new RegExp(`${SECRET}|ECONNREFUSED|127\\.0\\.0\\.1|select|postgres|tsquery`, "i"),
      );
    },
  );

  it("still validates input before touching the database", async () => {
    const api = await serveUnreachable();

    expect((await fetch(`${api}/search?sort=popular`)).status).toBe(400);
    expect((await fetch(`${api}/search?q=${"x".repeat(101)}`)).status).toBe(400);
  });

  it("answers 503 when the API runs without a configured database", async () => {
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

    expect((await fetch(`${api}/search?q=wool`)).status).toBe(503);
    expect((await fetch(`${api}/search/suggestions?q=wool`)).status).toBe(503);
  });
});
