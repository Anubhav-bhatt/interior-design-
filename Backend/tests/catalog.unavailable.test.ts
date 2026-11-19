import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

import { afterEach, describe, expect, it } from "vitest";

import { createApp, type AppDependencies } from "../src/app.ts";
import { createDatabase, isDatabaseUnavailableError } from "../src/db/database.ts";
import { createCatalogRepository } from "../src/db/repositories/catalog.repository.ts";
import { createLogger } from "../src/lib/logger.ts";
import { createCatalogService } from "../src/modules/catalog/catalog.service.ts";

const SECRET = "s3cret-value";

let server: Server | undefined;
let closeDatabase: (() => Promise<void>) | undefined;

async function serve(deps: Partial<AppDependencies>): Promise<string> {
  const app = createApp({
    logger: createLogger("silent"),
    database: null,
    databaseRequired: true,
    isShuttingDown: () => false,
    ...deps,
  });
  const listening = await new Promise<Server>((resolve) => {
    const instance = app.listen(0, "127.0.0.1", () => {
      resolve(instance);
    });
  });
  server = listening;
  return `http://127.0.0.1:${(listening.address() as AddressInfo).port}/api/v1`;
}

/** The real catalogue stack, pointed at a port where nothing listens. No PostgreSQL needed. */
function unreachableCatalog(): Pick<AppDependencies, "database" | "catalog"> {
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
  return { database, catalog: createCatalogService(createCatalogRepository(database.orm)) };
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

describe("catalogue endpoints when PostgreSQL is unreachable", () => {
  it.each([
    "/products",
    "/products/synthetic-plain-weave",
    "/collections",
    "/collections/synthetic-monsoon-edit",
  ])("GET %s returns a controlled 503", async (path) => {
    const api = await serve(unreachableCatalog());

    const response = await fetch(`${api}${path}`);
    const text = await response.text();
    const body = JSON.parse(text) as { error: Record<string, string> };

    expect(response.status).toBe(503);
    expect(body.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(body.error.requestId).toBe(response.headers.get("x-request-id"));
    expect(Object.keys(body.error).sort()).toEqual(["code", "message", "requestId"]);
    expect(text).not.toMatch(
      new RegExp(`${SECRET}|ECONNREFUSED|127\\.0\\.0\\.1|select|postgres`, "i"),
    );
  });

  it("still validates input before touching the database", async () => {
    const api = await serve(unreachableCatalog());

    const response = await fetch(`${api}/products?limit=999`);

    expect(response.status).toBe(400);
  });

  it("keeps liveness up and readiness down", async () => {
    const api = await serve(unreachableCatalog());

    const live = await fetch(`${api}/health/live`);
    const ready = await fetch(`${api}/health/ready`);

    expect(live.status).toBe(200);
    expect(ready.status).toBe(503);
  });

  it("returns 503 when the API runs without a configured database", async () => {
    const api = await serve({ database: null, databaseRequired: false });

    const response = await fetch(`${api}/products`);

    expect(response.status).toBe(503);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      "SERVICE_UNAVAILABLE",
    );
  });
});

describe("isDatabaseUnavailableError", () => {
  const withCode = (code: string, message = "boom") => Object.assign(new Error(message), { code });

  it("recognises network failures, shutdowns, pool exhaustion and timeouts", () => {
    for (const code of [
      "ECONNREFUSED",
      "ECONNRESET",
      "ENOTFOUND",
      "57P01",
      "57P03",
      "53300",
      "08006",
      "57014",
    ]) {
      expect(isDatabaseUnavailableError(withCode(code)), code).toBe(true);
    }
    expect(isDatabaseUnavailableError(new Error("timeout exceeded when trying to connect"))).toBe(
      true,
    );
    expect(isDatabaseUnavailableError(new Error("Connection terminated unexpectedly"))).toBe(true);
  });

  it("looks through the wrapper Drizzle puts around driver errors", () => {
    const wrapped = new Error("Failed query: select 1", { cause: withCode("ECONNREFUSED") });

    expect(isDatabaseUnavailableError(wrapped)).toBe(true);
  });

  it("does not mistake query bugs or other errors for an outage", () => {
    expect(isDatabaseUnavailableError(withCode("23505"))).toBe(false);
    expect(isDatabaseUnavailableError(withCode("42P01"))).toBe(false);
    expect(isDatabaseUnavailableError(new Error("Cannot read properties of undefined"))).toBe(
      false,
    );
    expect(isDatabaseUnavailableError("nope")).toBe(false);
  });
});
