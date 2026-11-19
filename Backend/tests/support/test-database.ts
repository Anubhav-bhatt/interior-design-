/*
 * Creating and dropping disposable PostgreSQL databases.
 *
 * Nothing here can touch the development database: every CREATE and DROP is
 * refused unless the name matches DISPOSABLE_NAME, and the only other database
 * connected to is PostgreSQL's own `postgres` maintenance database.
 */
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";

import pg from "pg";

export const TEST_DATABASE_PREFIX = "carpet_commerce_test_";

/** carpet_commerce_test_<unix seconds>_<6 random chars>[_<label>] */
const DISPOSABLE_NAME = /^carpet_commerce_test_(\d{10})_[a-z0-9]{6}(_[a-z0-9_]{1,24})?$/;

const STALE_AFTER_SECONDS = 60 * 60;

export function isDisposable(name: string): boolean {
  return DISPOSABLE_NAME.test(name);
}

export function assertDisposable(name: string): void {
  if (!isDisposable(name)) {
    throw new Error(`Refusing to touch "${name}": it is not a disposable test database.`);
  }
}

/**
 * The PostgreSQL server to create test databases on, and the role to do it as.
 * In order of preference, from the environment or Backend/.env:
 * TEST_DATABASE_URL, then MIGRATION_DATABASE_URL (the administrative role,
 * once the API has its own read-only role), then DATABASE_URL. Only the host
 * and credentials are used, never the database named in the URL.
 */
export function resolveServerUrl(): string {
  const envFile = path.resolve(import.meta.dirname, "../../.env");
  const fromFile = existsSync(envFile) ? parseEnv(readFileSync(envFile, "utf8")) : {};
  const pick = (name: string): string | undefined => process.env[name] ?? fromFile[name];
  const url =
    pick("TEST_DATABASE_URL") ?? pick("MIGRATION_DATABASE_URL") ?? pick("DATABASE_URL") ?? "";
  if (url === "") {
    throw new Error(
      "Integration tests need PostgreSQL. Set DATABASE_URL in Backend/.env (or TEST_DATABASE_URL).",
    );
  }
  return url;
}

export function databaseUrl(serverUrl: string, database: string): string {
  const url = new URL(serverUrl);
  url.pathname = `/${database}`;
  return url.toString();
}

/** A fresh identifier for one test run or script run. */
export function newRunId(): string {
  return `${Math.floor(Date.now() / 1000)}_${randomBytes(3).toString("hex")}`;
}

async function withMaintenanceClient<T>(
  serverUrl: string,
  work: (client: pg.Client) => Promise<T>,
): Promise<T> {
  const client = new pg.Client({
    connectionString: databaseUrl(serverUrl, "postgres"),
    connectionTimeoutMillis: 5_000,
    application_name: "carpet-commerce-tests",
  });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

export async function createTestDatabase(
  serverUrl: string,
  name: string,
  template?: string,
): Promise<void> {
  assertDisposable(name);
  if (template !== undefined) assertDisposable(template);
  await withMaintenanceClient(serverUrl, (client) =>
    client.query(
      `CREATE DATABASE "${name}"${template === undefined ? "" : ` TEMPLATE "${template}"`}`,
    ),
  );
}

export async function dropTestDatabase(serverUrl: string, name: string): Promise<void> {
  assertDisposable(name);
  await withMaintenanceClient(serverUrl, (client) =>
    client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`),
  );
}

async function listTestDatabases(serverUrl: string): Promise<string[]> {
  const result = await withMaintenanceClient(serverUrl, (client) =>
    client.query<{ datname: string }>(
      "SELECT datname FROM pg_database WHERE datname LIKE $1 ORDER BY datname",
      [`${TEST_DATABASE_PREFIX}%`],
    ),
  );
  return result.rows.map((row) => row.datname).filter((name) => DISPOSABLE_NAME.test(name));
}

/** Drops a login role created by a test. Refused unless the name is a disposable test name. */
export async function dropTestRole(serverUrl: string, name: string): Promise<void> {
  assertDisposable(name);
  await withMaintenanceClient(serverUrl, (client) => client.query(`DROP ROLE IF EXISTS "${name}"`));
}

async function listTestRoles(serverUrl: string): Promise<string[]> {
  const result = await withMaintenanceClient(serverUrl, (client) =>
    client.query<{ rolname: string }>("SELECT rolname FROM pg_roles WHERE rolname LIKE $1", [
      `${TEST_DATABASE_PREFIX}%`,
    ]),
  );
  return result.rows.map((row) => row.rolname).filter((name) => DISPOSABLE_NAME.test(name));
}

/** Drops every database and role created by the given run. */
export async function dropRunDatabases(serverUrl: string, runId: string): Promise<void> {
  for (const name of await listTestDatabases(serverUrl)) {
    if (name.startsWith(`${TEST_DATABASE_PREFIX}${runId}`)) await dropTestDatabase(serverUrl, name);
  }
  for (const name of await listTestRoles(serverUrl)) {
    if (name.startsWith(`${TEST_DATABASE_PREFIX}${runId}`)) await dropTestRole(serverUrl, name);
  }
}

/** Drops test databases and roles left behind by runs that crashed more than an hour ago. */
export async function dropStaleTestDatabases(serverUrl: string): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  for (const name of await listTestDatabases(serverUrl)) {
    const createdAt = Number(DISPOSABLE_NAME.exec(name)?.[1]);
    if (now - createdAt > STALE_AFTER_SECONDS) await dropTestDatabase(serverUrl, name);
  }
  for (const name of await listTestRoles(serverUrl)) {
    const createdAt = Number(DISPOSABLE_NAME.exec(name)?.[1]);
    if (now - createdAt > STALE_AFTER_SECONDS) await dropTestRole(serverUrl, name);
  }
}
