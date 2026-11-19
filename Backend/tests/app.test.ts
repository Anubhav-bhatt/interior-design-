import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

import { afterEach, describe, expect, it } from "vitest";

import { createApp, type AppDependencies } from "../src/app.ts";
import type { Database } from "../src/db/database.ts";
import { createLogger } from "../src/lib/logger.ts";

const SECRET_URL = "postgresql://app_user:s3cret-value@db.internal:5432/carpet";

const databaseUp: Database = { check: () => Promise.resolve(), close: () => Promise.resolve() };
const databaseDown: Database = {
  check: () => Promise.reject(new Error(`connect ECONNREFUSED ${SECRET_URL}`)),
  close: () => Promise.resolve(),
};

let server: Server | undefined;

/** Serves the real app over HTTP on an ephemeral port and returns its base URL. */
async function serve(overrides: Partial<AppDependencies> = {}): Promise<string> {
  const app = createApp({
    logger: createLogger("silent"),
    database: databaseUp,
    databaseRequired: true,
    isShuttingDown: () => false,
    ...overrides,
  });
  const listening = await new Promise<Server>((resolve) => {
    const instance = app.listen(0, "127.0.0.1", () => {
      resolve(instance);
    });
  });
  server = listening;
  return `http://127.0.0.1:${(listening.address() as AddressInfo).port}`;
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
});

describe("GET /api/v1/health/live", () => {
  it("reports liveness without consulting the database", async () => {
    const baseUrl = await serve({ database: databaseDown });

    const response = await fetch(`${baseUrl}/api/v1/health/live`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});

describe("GET /api/v1/health/ready", () => {
  it("returns 200 when the required database answers", async () => {
    const baseUrl = await serve();

    const response = await fetch(`${baseUrl}/api/v1/health/ready`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ready", checks: { database: "up" } });
  });

  it("returns 503 when the required database is unavailable, without leaking details", async () => {
    const baseUrl = await serve({ database: databaseDown });

    const response = await fetch(`${baseUrl}/api/v1/health/ready`);
    const text = await response.text();

    expect(response.status).toBe(503);
    expect(JSON.parse(text)).toEqual({ status: "not_ready", checks: { database: "down" } });
    expect(text).not.toContain("s3cret-value");
    expect(text).not.toContain("ECONNREFUSED");
  });

  it("stays ready but reports the outage when the database is optional", async () => {
    const baseUrl = await serve({ database: databaseDown, databaseRequired: false });

    const response = await fetch(`${baseUrl}/api/v1/health/ready`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ready", checks: { database: "down" } });
  });

  it("reports a disabled database when none is configured", async () => {
    const baseUrl = await serve({ database: null, databaseRequired: false });

    const response = await fetch(`${baseUrl}/api/v1/health/ready`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ready", checks: { database: "disabled" } });
  });

  it("returns 503 while the server is shutting down", async () => {
    const baseUrl = await serve({ isShuttingDown: () => true });

    const response = await fetch(`${baseUrl}/api/v1/health/ready`);

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "shutting_down" });
  });
});

describe("error handling", () => {
  it("returns the error envelope for unknown routes", async () => {
    const baseUrl = await serve();

    const response = await fetch(`${baseUrl}/api/v1/does-not-exist`);
    const body = (await response.json()) as { error: Record<string, string> };

    expect(response.status).toBe(404);
    expect(body.error.code).toBe("NOT_FOUND");
    expect(body.error.requestId).toBe(response.headers.get("x-request-id"));
    expect(Object.keys(body.error).sort()).toEqual(["code", "message", "requestId"]);
  });

  it("rejects malformed JSON with a controlled 400", async () => {
    const baseUrl = await serve();

    const response = await fetch(`${baseUrl}/api/v1/health/live`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: '{"broken": ',
    });
    const text = await response.text();

    expect(response.status).toBe(400);
    expect((JSON.parse(text) as { error: { code: string } }).error.code).toBe("INVALID_JSON");
    expect(text).not.toMatch(/SyntaxError|at JSON\.parse|node_modules/);
  });

  it("rejects JSON bodies over the size limit with 413", async () => {
    const baseUrl = await serve();

    const response = await fetch(`${baseUrl}/api/v1/health/live`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ padding: "x".repeat(150 * 1024) }),
    });

    expect(response.status).toBe(413);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      "PAYLOAD_TOO_LARGE",
    );
  });
});

describe("response headers", () => {
  it("sets security headers and hides the framework", async () => {
    const baseUrl = await serve();

    const response = await fetch(`${baseUrl}/api/v1/health/live`);

    expect(response.headers.get("x-powered-by")).toBeNull();
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(response.headers.get("strict-transport-security")).toContain("max-age=");
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("echoes a well-formed request ID and replaces a malformed one", async () => {
    const baseUrl = await serve();

    const kept = await fetch(`${baseUrl}/api/v1/health/live`, {
      headers: { "x-request-id": "gateway-abc-12345" },
    });
    const replaced = await fetch(`${baseUrl}/api/v1/health/live`, {
      headers: { "x-request-id": "bad id <script>" },
    });

    expect(kept.headers.get("x-request-id")).toBe("gateway-abc-12345");
    expect(replaced.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
  });
});
