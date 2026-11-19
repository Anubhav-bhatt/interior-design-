import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";

import type { DatabaseConfig } from "../config/env.ts";
import type { Logger } from "../lib/logger.ts";
import { ROLE_PRIVILEGES_SQL, type RolePrivileges } from "./roles.ts";

export interface Database {
  /** Resolves when PostgreSQL answers a trivial query; rejects otherwise. */
  check(): Promise<void>;
  /** Waits for in-flight queries, then closes every pooled connection. */
  close(): Promise<void>;
}

/** Type-safe query builder bound to the application's single connection pool. */
export type Orm = NodePgDatabase;

export interface PoolStats {
  /** Open connections, in use or idle. Never exceeds DATABASE_POOL_MAX. */
  total: number;
  idle: number;
  /** Callers queued for a connection. */
  waiting: number;
}

export interface PostgresDatabase extends Database {
  readonly orm: Orm;
  poolStats(): PoolStats;
  /** What the connected role is allowed to do, for the startup privilege check. */
  privileges(): Promise<RolePrivileges>;
}

export interface DatabaseOptions {
  /** Observes every statement sent through `orm`. For tests and diagnostics. */
  onQuery?: (sql: string, params: unknown[]) => void;
}

/** The driver error underneath any wrappers (Drizzle wraps failures in a `cause`). */
function rootCause(error: unknown): unknown {
  let current = error;
  for (let depth = 0; depth < 5; depth += 1) {
    const cause = (current as { cause?: unknown } | null)?.cause;
    if (cause === undefined || cause === null) break;
    current = cause;
  }
  return current;
}

/**
 * Reduces a database error to fields that are safe to log: the driver's code
 * and message, never SQL parameters. Connection strings are stripped in case a
 * driver ever echoes one back in a message.
 */
export function describeDatabaseError(error: unknown): { code?: string; message: string } {
  const cause = rootCause(error);
  if (!(cause instanceof Error)) {
    return { message: "Unknown database error" };
  }
  const message = cause.message.replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted]");
  const code = (cause as { code?: unknown }).code;
  return typeof code === "string" ? { code, message } : { message };
}

const NETWORK_ERROR_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EPIPE",
]);

// PostgreSQL SQLSTATEs meaning "cannot serve this now" rather than "the query is wrong".
const UNAVAILABLE_SQLSTATES = new Set([
  "57P01", // admin_shutdown
  "57P02", // crash_shutdown
  "57P03", // cannot_connect_now
  "53300", // too_many_connections
  "57014", // query_canceled (statement timeout)
]);

const UNAVAILABLE_MESSAGE =
  /timeout exceeded when trying to connect|connection terminated|query read timeout|connection timeout/i;

/**
 * True when a failure means PostgreSQL could not be reached or could not
 * answer in time, so the caller should report 503 rather than a server bug.
 */
export function isDatabaseUnavailableError(error: unknown): boolean {
  const cause = rootCause(error);
  if (!(cause instanceof Error)) return false;

  const code = (cause as { code?: unknown }).code;
  if (typeof code === "string") {
    if (NETWORK_ERROR_CODES.has(code) || UNAVAILABLE_SQLSTATES.has(code)) return true;
    if (code.startsWith("08")) return true; // connection_exception class
  }
  return UNAVAILABLE_MESSAGE.test(cause.message);
}

export function createDatabase(
  config: DatabaseConfig,
  logger: Logger,
  options: DatabaseOptions = {},
): PostgresDatabase {
  // Connections are opened lazily, so constructing the pool never throws on an
  // unreachable server; availability is reported through `check()`.
  const pool = new pg.Pool({
    connectionString: config.url,
    max: config.poolMax,
    connectionTimeoutMillis: config.connectionTimeoutMs,
    idleTimeoutMillis: config.idleTimeoutMs,
    query_timeout: config.queryTimeoutMs,
    statement_timeout: config.queryTimeoutMs,
    application_name: "carpet-commerce-api",
  });

  // Without this listener an idle client dropping its connection would crash the process.
  pool.on("error", (error) => {
    logger.error({ db: describeDatabaseError(error) }, "Idle PostgreSQL connection failed");
  });

  const { onQuery } = options;
  // Drizzle runs on the pool above; it never opens connections of its own.
  const orm = drizzle(pool, onQuery === undefined ? {} : { logger: { logQuery: onQuery } });

  return {
    orm,
    async check() {
      await pool.query("SELECT 1");
    },
    async close() {
      await pool.end();
    },
    poolStats() {
      return { total: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount };
    },
    async privileges() {
      const { rows } = await pool.query<RolePrivileges>(ROLE_PRIVILEGES_SQL);
      const [privileges] = rows;
      if (privileges === undefined) throw new Error("Could not read the current role");
      return privileges;
    },
  };
}
