import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withJobLock } from "../../src/db/job-lock.ts";
import { openTestDatabase, type TestDatabase } from "../support/integration.ts";

const run = promisify(execFile);
const CLEANUP = path.resolve(import.meta.dirname, "../../scripts/auth-cleanup.ts");

describe("scheduled jobs run one at a time", () => {
  let db: TestDatabase;

  beforeAll(async () => {
    db = await openTestDatabase("job_lock");
  });

  afterAll(async () => {
    await db.close();
  });

  const cleanup = () =>
    run(process.execPath, [CLEANUP], {
      env: { PATH: process.env.PATH ?? "", DATABASE_URL: db.url, MIGRATION_DATABASE_URL: db.url },
    });

  it("skips a run while another holds the lock, and runs again once it ends", async () => {
    let release: () => void = () => undefined;
    const holding = new Promise<void>((resolve) => {
      release = resolve;
    });
    let started: () => void = () => undefined;
    const running = new Promise<void>((resolve) => {
      started = resolve;
    });
    const first = withJobLock(db.url, "cleanup", async () => {
      started();
      await holding;
      return "done";
    });
    await running;

    expect(await withJobLock(db.url, "cleanup", () => Promise.resolve("again"))).toEqual({
      ran: false,
    });
    // The real command, started while the other run is still going.
    expect((await cleanup()).stdout).toContain("Another clean-up is still running");

    release();
    expect(await first).toEqual({ ran: true, result: "done" });
    expect((await cleanup()).stdout).toContain("Removed:");
  });

  it("releases the lock when a run fails", async () => {
    await expect(
      withJobLock(db.url, "cleanup", () => Promise.reject(new Error("broke"))),
    ).rejects.toThrow("broke");
    expect(await withJobLock(db.url, "cleanup", () => Promise.resolve(1))).toEqual({
      ran: true,
      result: 1,
    });
  });
});
