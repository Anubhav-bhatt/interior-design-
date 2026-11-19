import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  MIGRATIONS_FOLDER,
  migrationStatus,
  readMigrationFiles,
  runMigrations,
} from "../../src/db/migrations.ts";
import { openTestDatabase, type TestDatabase } from "../support/integration.ts";

const HISTORY = "drizzle.__drizzle_migrations";

interface Journal {
  entries: { idx: number; version: string; when: number; tag: string; breakpoints: boolean }[];
}

const temporaryFolders: string[] = [];

/** A scratch copy of the real migrations folder that a test may alter freely. */
function copyOfMigrations(alter: (folder: string, journal: Journal) => void): string {
  const folder = mkdtempSync(path.join(tmpdir(), "carpet-migrations-"));
  temporaryFolders.push(folder);
  cpSync(MIGRATIONS_FOLDER, folder, { recursive: true });
  const journalPath = path.join(folder, "meta/_journal.json");
  const journal = JSON.parse(readFileSync(journalPath, "utf8")) as Journal;
  alter(folder, journal);
  writeFileSync(journalPath, JSON.stringify(journal));
  return folder;
}

describe("migrations", () => {
  const files = readMigrationFiles();
  let db: TestDatabase;

  beforeAll(async () => {
    db = await openTestDatabase("migrate", { empty: true });
  });

  afterAll(async () => {
    await db.close();
    for (const folder of temporaryFolders) rmSync(folder, { recursive: true, force: true });
  });

  it("applies every migration to an empty database and records each one", async () => {
    const plan = await runMigrations(db.url);

    expect(plan.applied).toEqual([]);
    expect(plan.pending.map((file) => file.tag)).toEqual(files.map((file) => file.tag));

    const tables = await db.admin.query<{ tablename: string }>(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
    );
    expect(tables.rows.map((row) => row.tablename)).toEqual([
      "auth_throttles",
      "cart_items",
      "carts",
      "categories",
      "collections",
      "customer_credentials",
      "customer_security_events",
      "customer_sessions",
      "customer_tokens",
      "customers",
      "enquiries",
      "enquiry_notifications",
      "inventory_levels",
      "materials",
      "product_collections",
      "product_materials",
      "product_media",
      "product_search",
      "product_variants",
      "products",
    ]);

    const history = await db.admin.query<{ hash: string }>(
      `SELECT hash FROM ${HISTORY} ORDER BY id`,
    );
    expect(history.rows.map((row) => row.hash)).toEqual(files.map((file) => file.hash));
  });

  it("does nothing when everything is already applied", async () => {
    const plan = await runMigrations(db.url);

    expect(plan.pending).toEqual([]);
    expect(plan.applied).toHaveLength(files.length);
    const history = await db.admin.query(`SELECT 1 FROM ${HISTORY}`);
    expect(history.rowCount).toBe(files.length);
  });

  it("reports status without changing the database", async () => {
    const status = await migrationStatus(db.url);

    expect(status.applied.map((file) => file.tag)).toEqual(files.map((file) => file.tag));
    expect(status.pending).toEqual([]);
  });

  it("refuses to continue when an applied migration file was edited", async () => {
    const edited = copyOfMigrations((folder) => {
      const first = path.join(folder, `${files[0]?.tag}.sql`);
      writeFileSync(first, `${readFileSync(first, "utf8")}\n-- edited after release\n`);
    });

    await expect(runMigrations(db.url, edited)).rejects.toThrow(/edited after it was applied/);
  });

  it("refuses to continue when applied history differs from the journal", async () => {
    const regenerated = copyOfMigrations((_folder, journal) => {
      for (const entry of journal.entries) entry.when += 5;
    });

    await expect(runMigrations(db.url, regenerated)).rejects.toThrow(/history has diverged/);
  });

  it("refuses to run when the database is ahead of the code", async () => {
    const older = copyOfMigrations((_folder, journal) => {
      journal.entries.pop();
    });

    await expect(runMigrations(db.url, older)).rejects.toThrow(/newer version/);
  });

  it("rejects a journal whose entries are out of order", () => {
    const misordered = copyOfMigrations((_folder, journal) => {
      const [first, second] = journal.entries;
      if (first === undefined || second === undefined) throw new Error("need two migrations");
      second.when = first.when - 1;
    });

    expect(() => readMigrationFiles(misordered)).toThrow(/out of order/);
  });

  it("rolls back completely when a migration fails part-way", async () => {
    const failing = copyOfMigrations((folder, journal) => {
      const last = journal.entries.at(-1);
      if (last === undefined) throw new Error("need a migration");
      writeFileSync(
        path.join(folder, "9999_fails.sql"),
        "CREATE TABLE atomic_probe (id integer);\n--> statement-breakpoint\nSELECT * FROM table_that_does_not_exist;\n",
      );
      journal.entries.push({
        ...last,
        idx: last.idx + 1,
        when: last.when + 1000,
        tag: "9999_fails",
      });
    });

    await expect(runMigrations(db.url, failing)).rejects.toThrow();

    const probe = await db.admin.query<{ present: boolean }>(
      "SELECT to_regclass('public.atomic_probe') IS NOT NULL AS present",
    );
    expect(probe.rows[0]?.present).toBe(false);
    const history = await db.admin.query(`SELECT 1 FROM ${HISTORY}`);
    expect(history.rowCount).toBe(files.length);
  });

  it("never lets two concurrent runs both apply the migrations", async () => {
    const fresh = await openTestDatabase("migrate_lock", { empty: true });
    try {
      const outcomes = await Promise.allSettled([
        runMigrations(fresh.url),
        runMigrations(fresh.url),
        runMigrations(fresh.url),
      ]);

      expect(outcomes.some((outcome) => outcome.status === "fulfilled")).toBe(true);
      for (const outcome of outcomes) {
        if (outcome.status === "rejected") {
          expect(String(outcome.reason)).toMatch(/holds the lock/);
        }
      }
      const history = await fresh.admin.query(`SELECT 1 FROM ${HISTORY}`);
      expect(history.rowCount).toBe(files.length);
    } finally {
      await fresh.close();
    }
  });
});
