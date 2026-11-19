import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

/** `Backend/migrations`, whether this module runs from `src/db` or `dist/db`. */
export const MIGRATIONS_FOLDER = path.resolve(import.meta.dirname, "../../migrations");

// Where Drizzle records applied migrations (its defaults, stated explicitly).
const HISTORY_SCHEMA = "drizzle";
const HISTORY_TABLE = "__drizzle_migrations";

/** Every database this project may migrate has a name with this prefix. */
const DATABASE_NAME_PATTERN = /^carpet_commerce_[a-z0-9_]+$/;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

// Arbitrary constant identifying "carpet-commerce schema migration" as an advisory lock.
const ADVISORY_LOCK_KEY = 7_203_114_001;

/** A refusal or failure that is safe to print: it never contains credentials. */
export class MigrationError extends Error {
  override readonly name = "MigrationError";
}

export interface MigrationFile {
  readonly tag: string;
  /** Journal timestamp; Drizzle orders and records migrations by it. */
  readonly when: number;
  /** SHA-256 of the SQL file, as Drizzle stores it. */
  readonly hash: string;
}

export interface MigrationPlan {
  readonly applied: readonly MigrationFile[];
  readonly pending: readonly MigrationFile[];
}

export interface MigrationTarget {
  readonly host: string;
  readonly database: string;
}

/**
 * Decides whether a connection string may be migrated, before anything connects.
 *
 * - The database name must carry the project prefix, so a mistyped URL cannot
 *   point the migrations at some other application's database.
 * - Anything that is not a local development database (a remote host, or
 *   `NODE_ENV=production`) additionally requires `MIGRATE_CONFIRM_DATABASE`
 *   to repeat the exact database name.
 */
export function assertMigrationTarget(
  databaseUrl: string | undefined,
  env: Record<string, string | undefined>,
): MigrationTarget {
  if (databaseUrl === undefined || databaseUrl.trim() === "") {
    throw new MigrationError("No database URL: set MIGRATION_DATABASE_URL or DATABASE_URL.");
  }

  let url: URL;
  try {
    url = new URL(databaseUrl);
  } catch {
    throw new MigrationError("The database URL is not a valid URL.");
  }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new MigrationError("The database URL must use the postgresql:// scheme.");
  }

  const database = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (!DATABASE_NAME_PATTERN.test(database)) {
    throw new MigrationError(
      `Refusing to migrate database "${database}": its name must start with "carpet_commerce_".`,
    );
  }

  const isLocal = LOCAL_HOSTS.has(url.hostname);
  if ((!isLocal || env.NODE_ENV === "production") && env.MIGRATE_CONFIRM_DATABASE !== database) {
    throw new MigrationError(
      `Refusing to migrate "${database}" on ${url.hostname} without confirmation: ` +
        `set MIGRATE_CONFIRM_DATABASE=${database} to proceed.`,
    );
  }

  return { host: url.hostname, database };
}

/** Reads the journal and hashes each SQL file exactly as Drizzle's migrator does. */
export function readMigrationFiles(folder: string = MIGRATIONS_FOLDER): MigrationFile[] {
  const journal = JSON.parse(readFileSync(path.join(folder, "meta/_journal.json"), "utf8")) as {
    entries: { tag: string; when: number }[];
  };

  const files = journal.entries.map((entry) => ({
    tag: entry.tag,
    when: entry.when,
    hash: createHash("sha256")
      .update(readFileSync(path.join(folder, `${entry.tag}.sql`)))
      .digest("hex"),
  }));

  // Drizzle applies a file only if it is newer than the last applied one, so a
  // journal that is not strictly increasing would have entries silently skipped.
  files.forEach((file, index) => {
    const previous = files[index - 1];
    if (previous !== undefined && file.when <= previous.when) {
      throw new MigrationError(
        `Migration journal is out of order: "${file.tag}" is not newer than "${previous.tag}". ` +
          `Regenerate the later migration after merging.`,
      );
    }
  });

  return files;
}

/**
 * Compares the migration files with what the database says was applied.
 *
 * Drizzle's own migrator trusts timestamps alone. This check additionally
 * refuses to continue when history has diverged: an applied file was edited,
 * removed or reordered, or the database is ahead of this code.
 */
export async function planMigrations(
  client: pg.ClientBase,
  folder: string = MIGRATIONS_FOLDER,
): Promise<MigrationPlan> {
  const files = readMigrationFiles(folder);

  const history = `${HISTORY_SCHEMA}.${HISTORY_TABLE}`;
  const exists = await client.query<{ present: boolean }>(
    "SELECT to_regclass($1) IS NOT NULL AS present",
    [history],
  );
  const rows =
    exists.rows[0]?.present === true
      ? (
          await client.query<{ hash: string; created_at: string }>(
            `SELECT hash, created_at FROM ${history} ORDER BY created_at, id`,
          )
        ).rows
      : [];

  rows.forEach((row, index) => {
    const file = files[index];
    if (file === undefined) {
      throw new MigrationError(
        `The database has ${rows.length} applied migrations but this code only knows ${files.length}. ` +
          `It was migrated by a newer version; deploy that version instead of migrating.`,
      );
    }
    if (Number(row.created_at) !== file.when) {
      throw new MigrationError(
        `Applied migration #${index + 1} is not "${file.tag}": migration history has diverged ` +
          `(a migration was removed, reordered or regenerated after being applied).`,
      );
    }
    if (row.hash !== file.hash) {
      throw new MigrationError(
        `Migration "${file.tag}" was edited after it was applied. ` +
          `Restore the original file and put the change in a new migration.`,
      );
    }
  });

  return { applied: files.slice(0, rows.length), pending: files.slice(rows.length) };
}

async function withClient<T>(
  databaseUrl: string,
  work: (client: pg.Client) => Promise<T>,
): Promise<T> {
  const client = new pg.Client({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 5_000,
    application_name: "carpet-commerce-migrate",
  });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

/** Reports applied and pending migrations without changing anything. */
export function migrationStatus(
  databaseUrl: string,
  folder: string = MIGRATIONS_FOLDER,
): Promise<MigrationPlan> {
  return withClient(databaseUrl, (client) => planMigrations(client, folder));
}

/**
 * Applies pending migrations on one dedicated connection.
 *
 * The run holds an advisory lock so two deployments cannot migrate at once,
 * verifies history first, and applies all pending files in a single
 * transaction: if any statement fails, the database is left exactly as it was.
 */
export function runMigrations(
  databaseUrl: string,
  folder: string = MIGRATIONS_FOLDER,
): Promise<MigrationPlan> {
  return withClient(databaseUrl, async (client) => {
    const lock = await client.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_lock($1) AS locked",
      [ADVISORY_LOCK_KEY],
    );
    if (lock.rows[0]?.locked !== true) {
      throw new MigrationError("Another migration run holds the lock; try again when it finishes.");
    }

    try {
      const plan = await planMigrations(client, folder);
      if (plan.pending.length > 0) {
        // Fail rather than queue behind a long-held lock and stall the application.
        await client.query("SET lock_timeout = '10s'");
        await migrate(drizzle(client), {
          migrationsFolder: folder,
          migrationsSchema: HISTORY_SCHEMA,
          migrationsTable: HISTORY_TABLE,
        });
      }
      return plan;
    } finally {
      await client.query("SELECT pg_advisory_unlock($1)", [ADVISORY_LOCK_KEY]);
    }
  });
}
