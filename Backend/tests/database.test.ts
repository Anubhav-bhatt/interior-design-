import { createServer, type AddressInfo, type Server, type Socket } from "node:net";

import { afterEach, describe, expect, it } from "vitest";

import type { DatabaseConfig } from "../src/config/env.ts";
import { createDatabase, describeDatabaseError } from "../src/db/database.ts";
import { createLogger } from "../src/lib/logger.ts";

const logger = createLogger("silent");

function configFor(port: number, overrides: Partial<DatabaseConfig> = {}): DatabaseConfig {
  return {
    url: `postgresql://app_user:s3cret-value@127.0.0.1:${port}/carpet_commerce_test`,
    poolMax: 2,
    connectionTimeoutMs: 300,
    idleTimeoutMs: 1_000,
    queryTimeoutMs: 1_000,
    ...overrides,
  };
}

let blackhole: Server | undefined;

afterEach(async () => {
  await new Promise<void>((resolve) => {
    if (blackhole === undefined) {
      resolve();
      return;
    }
    blackhole.close(() => {
      resolve();
    });
    blackhole = undefined;
  });
});

// These tests exercise the real `pg` pool against real sockets; they do not need PostgreSQL.
describe("createDatabase", () => {
  it("does not connect until first use", async () => {
    const database = createDatabase(configFor(1), logger);

    await expect(database.close()).resolves.toBeUndefined();
  });

  it("rejects the readiness check when nothing is listening", async () => {
    const database = createDatabase(configFor(1), logger);

    await expect(database.check()).rejects.toThrow();
    await database.close();
  });

  it("gives up after the connection timeout when the server never responds", async () => {
    // Accepts TCP connections but never speaks the PostgreSQL protocol.
    const sockets = new Set<Socket>();
    const listening = createServer((socket) => {
      sockets.add(socket);
      socket.on("error", () => undefined);
    });
    blackhole = listening;
    await new Promise<void>((resolve) => {
      listening.listen(0, "127.0.0.1", resolve);
    });
    const { port } = listening.address() as AddressInfo;
    const database = createDatabase(configFor(port), logger);

    const startedAt = Date.now();
    await expect(database.check()).rejects.toThrow(/timeout/i);
    expect(Date.now() - startedAt).toBeLessThan(2_000);

    await database.close();
    for (const socket of sockets) socket.destroy();
  });
});

describe("describeDatabaseError", () => {
  it("keeps the error code and strips connection strings", () => {
    const error = Object.assign(
      new Error("could not connect to postgresql://app_user:s3cret-value@db.internal:5432/carpet"),
      { code: "ECONNREFUSED" },
    );

    const described = describeDatabaseError(error);

    expect(described.code).toBe("ECONNREFUSED");
    expect(described.message).not.toContain("s3cret-value");
    expect(described.message).toContain("[redacted]");
  });

  it("handles non-Error values", () => {
    expect(describeDatabaseError("boom")).toEqual({ message: "Unknown database error" });
  });
});
