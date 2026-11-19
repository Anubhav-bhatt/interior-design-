import { sql, type SQL } from "drizzle-orm";

import type { Orm } from "../database.ts";

/*
 * Customer identity: accounts, credentials, sessions, one-time tokens,
 * attempt throttles and security events.
 *
 * Every UPDATE here touches only the columns the API's runtime role may
 * change (migration 0006), and security events are only ever inserted.
 * Durations are passed as milliseconds and turned into intervals in SQL, and
 * every "now" is PostgreSQL's clock, so application servers' clocks never
 * decide whether a session is still valid.
 */

export type CustomerStatus = "active" | "disabled" | "closed";
export type TokenPurpose = "email_verification" | "password_reset";
export type SessionEndReason =
  | "signed_out"
  | "signed_out_elsewhere"
  | "rotated"
  | "password_changed"
  | "password_reset"
  | "session_limit";
export type SecurityEventType =
  | "registered"
  | "signed_in"
  | "sign_in_failed"
  | "sign_in_throttled"
  | "signed_out"
  | "signed_out_elsewhere"
  | "password_changed"
  | "password_reset_requested"
  | "password_reset_completed"
  | "email_verification_sent"
  | "email_verified"
  | "profile_updated";

export interface CustomerRecord {
  id: string;
  email: string;
  status: CustomerStatus;
  name: string | null;
  emailVerifiedAt: Date | null;
  createdAt: Date;
}

export interface SessionRecord {
  id: string;
  customerId: string;
  createdAt: Date;
  lastSeenAt: Date;
  expiresAt: Date;
}

export interface ThrottleRule {
  /** Attempts allowed within the window before the key is blocked. */
  limit: number;
  windowMs: number;
  blockMs: number;
}

type Row = Record<string, unknown>;

const text = (value: unknown): string =>
  typeof value === "string"
    ? value
    : typeof value === "number" || typeof value === "bigint"
      ? value.toString()
      : JSON.stringify(value);
const time = (value: unknown): Date => (value instanceof Date ? value : new Date(text(value)));
const maybeTime = (value: unknown): Date | null => (value === null ? null : time(value));
const ms = (milliseconds: number): SQL => sql`(${milliseconds}::bigint * interval '1 millisecond')`;

const CUSTOMER_COLUMNS = sql`c.id, c.email, c.status, c.name, c.email_verified_at, c.created_at`;

function toCustomer(row: Row): CustomerRecord {
  return {
    id: text(row.id),
    email: text(row.email),
    status: text(row.status) as CustomerStatus,
    name: row.name === null ? null : text(row.name),
    emailVerifiedAt: maybeTime(row.email_verified_at),
    createdAt: time(row.created_at),
  };
}

function toSession(row: Row): SessionRecord {
  return {
    id: text(row.session_id),
    customerId: text(row.id),
    createdAt: time(row.session_created_at),
    lastSeenAt: time(row.last_seen_at),
    expiresAt: time(row.expires_at),
  };
}

export interface IdentityRepository {
  findByEmail(email: string): Promise<(CustomerRecord & { passwordHash: string | null }) | null>;
  findById(id: string): Promise<CustomerRecord | null>;
  /** Null when the address is already registered. */
  createCustomer(input: {
    email: string;
    name: string | null;
    passwordHash: string;
  }): Promise<CustomerRecord | null>;
  setName(customerId: string, name: string | null): Promise<CustomerRecord | null>;
  passwordHash(customerId: string): Promise<string | null>;
  setPassword(customerId: string, passwordHash: string): Promise<void>;
  markEmailVerified(customerId: string): Promise<void>;

  createSession(input: {
    customerId: string;
    tokenHash: string;
    absoluteMs: number;
    maxSessions: number;
  }): Promise<SessionRecord>;
  /** The session and its customer, if the session is live and the account active. */
  findLiveSession(
    tokenHash: string,
    idleMs: number,
  ): Promise<{ session: SessionRecord; customer: CustomerRecord } | null>;
  touchSession(sessionId: string): Promise<void>;
  revokeSessionByToken(tokenHash: string, reason: SessionEndReason): Promise<string | null>;
  revokeSession(sessionId: string, reason: SessionEndReason): Promise<void>;
  revokeSessions(
    customerId: string,
    reason: SessionEndReason,
    exceptSessionId?: string,
  ): Promise<number>;
  countLiveSessions(customerId: string, idleMs: number): Promise<number>;
  deleteEndedSessions(customerId: string, idleMs: number): Promise<number>;

  issueToken(input: {
    customerId: string;
    purpose: TokenPurpose;
    tokenHash: string;
    lifetimeMs: number;
  }): Promise<void>;
  /** The customer of a live (unused, unexpired) token, without using it. */
  peekToken(tokenHash: string, purpose: TokenPurpose): Promise<string | null>;
  /** Marks a live token used and returns its customer, or null if it is unknown, used or expired. */
  consumeToken(tokenHash: string, purpose: TokenPurpose): Promise<string | null>;

  /** When a key is blocked, the time it is blocked until; otherwise null. */
  throttleBlockedUntil(key: string): Promise<Date | null>;
  /** Counts one attempt against a key; returns the block end if this attempt reached the limit. */
  throttleHit(key: string, rule: ThrottleRule): Promise<Date | null>;
  throttleClear(key: string): Promise<void>;

  recordEvent(
    customerId: string | null,
    type: SecurityEventType,
    details?: Record<string, string | number | boolean>,
  ): Promise<void>;

  /** Removes ended sessions, spent tokens, idle throttles and old events (run by an operator job). */
  cleanup(input: { idleMs: number; eventRetentionDays: number }): Promise<Record<string, number>>;
}

export function createIdentityRepository(orm: Orm): IdentityRepository {
  const rows = async (query: SQL): Promise<Row[]> => (await orm.execute(query)).rows;

  return {
    async findByEmail(email) {
      const [row] = await rows(sql`
        SELECT ${CUSTOMER_COLUMNS}, cr.password_hash
        FROM customers c LEFT JOIN customer_credentials cr ON cr.customer_id = c.id
        WHERE c.email = ${email}`);
      return row === undefined
        ? null
        : {
            ...toCustomer(row),
            passwordHash: row.password_hash === null ? null : text(row.password_hash),
          };
    },

    async findById(id) {
      const [row] = await rows(
        sql`SELECT ${CUSTOMER_COLUMNS} FROM customers c WHERE c.id = ${id}::uuid`,
      );
      return row === undefined ? null : toCustomer(row);
    },

    createCustomer({ email, name, passwordHash }) {
      return orm.transaction(async (tx) => {
        const created = (
          await tx.execute(sql`
            INSERT INTO customers AS c (email, name) VALUES (${email}, ${name})
            ON CONFLICT (email) DO NOTHING
            RETURNING ${CUSTOMER_COLUMNS}`)
        ).rows as Row[];
        const [row] = created;
        if (row === undefined) return null;
        const customer = toCustomer(row);
        await tx.execute(sql`
          INSERT INTO customer_credentials (customer_id, password_hash) VALUES (${customer.id}::uuid, ${passwordHash})`);
        await tx.execute(sql`
          INSERT INTO customer_security_events (customer_id, type) VALUES (${customer.id}::uuid, 'registered')`);
        return customer;
      });
    },

    async setName(customerId, name) {
      const [row] = await rows(sql`
        UPDATE customers AS c SET name = ${name} WHERE c.id = ${customerId}::uuid
        RETURNING ${CUSTOMER_COLUMNS}`);
      return row === undefined ? null : toCustomer(row);
    },

    async passwordHash(customerId) {
      const [row] = await rows(sql`
        SELECT password_hash FROM customer_credentials WHERE customer_id = ${customerId}::uuid`);
      return row === undefined ? null : text(row.password_hash);
    },

    async setPassword(customerId, passwordHash) {
      await orm.execute(sql`
        UPDATE customer_credentials SET password_hash = ${passwordHash}, password_changed_at = now()
        WHERE customer_id = ${customerId}::uuid`);
    },

    async markEmailVerified(customerId) {
      await orm.execute(sql`
        UPDATE customers SET email_verified_at = now()
        WHERE id = ${customerId}::uuid AND email_verified_at IS NULL`);
    },

    createSession({ customerId, tokenHash, absoluteMs, maxSessions }) {
      return orm.transaction(async (tx) => {
        const [row] = (
          await tx.execute(sql`
            INSERT INTO customer_sessions (customer_id, token_hash, expires_at)
            VALUES (${customerId}::uuid, ${tokenHash}, now() + ${ms(absoluteMs)})
            RETURNING id AS session_id, customer_id AS id, created_at AS session_created_at, last_seen_at, expires_at`)
        ).rows as Row[];
        if (row === undefined) throw new Error("Session insert returned no row");
        // Concurrent sessions are allowed up to a limit; beyond it the oldest are signed out.
        await tx.execute(sql`
          UPDATE customer_sessions SET revoked_at = now(), revoked_reason = 'session_limit'
          WHERE id IN (
            SELECT id FROM customer_sessions
            WHERE customer_id = ${customerId}::uuid AND revoked_at IS NULL AND expires_at > now()
            ORDER BY created_at DESC, id DESC
            OFFSET ${maxSessions}
          )`);
        return toSession(row);
      });
    },

    async findLiveSession(tokenHash, idleMs) {
      const [row] = await rows(sql`
        SELECT s.id AS session_id, s.created_at AS session_created_at, s.last_seen_at, s.expires_at,
               ${CUSTOMER_COLUMNS}
        FROM customer_sessions s JOIN customers c ON c.id = s.customer_id
        WHERE s.token_hash = ${tokenHash}
          AND s.revoked_at IS NULL
          AND s.expires_at > now()
          AND s.last_seen_at > now() - ${ms(idleMs)}
          AND c.status = 'active'`);
      return row === undefined ? null : { session: toSession(row), customer: toCustomer(row) };
    },

    async touchSession(sessionId) {
      await orm.execute(sql`
        UPDATE customer_sessions SET last_seen_at = now()
        WHERE id = ${sessionId}::uuid AND revoked_at IS NULL`);
    },

    async revokeSessionByToken(tokenHash, reason) {
      const [row] = await rows(sql`
        UPDATE customer_sessions SET revoked_at = now(), revoked_reason = ${reason}::session_end_reason
        WHERE token_hash = ${tokenHash} AND revoked_at IS NULL
        RETURNING customer_id`);
      return row === undefined ? null : text(row.customer_id);
    },

    async revokeSession(sessionId, reason) {
      await orm.execute(sql`
        UPDATE customer_sessions SET revoked_at = now(), revoked_reason = ${reason}::session_end_reason
        WHERE id = ${sessionId}::uuid AND revoked_at IS NULL`);
    },

    async revokeSessions(customerId, reason, exceptSessionId) {
      const result = await orm.execute(sql`
        UPDATE customer_sessions SET revoked_at = now(), revoked_reason = ${reason}::session_end_reason
        WHERE customer_id = ${customerId}::uuid AND revoked_at IS NULL AND expires_at > now()
          ${exceptSessionId === undefined ? sql`` : sql`AND id <> ${exceptSessionId}::uuid`}`);
      return result.rowCount ?? 0;
    },

    async countLiveSessions(customerId, idleMs) {
      const [row] = await rows(sql`
        SELECT count(*)::int AS live FROM customer_sessions
        WHERE customer_id = ${customerId}::uuid AND revoked_at IS NULL
          AND expires_at > now() AND last_seen_at > now() - ${ms(idleMs)}`);
      return Number(row?.live ?? 0);
    },

    async deleteEndedSessions(customerId, idleMs) {
      const result = await orm.execute(sql`
        DELETE FROM customer_sessions
        WHERE customer_id = ${customerId}::uuid
          AND (revoked_at IS NOT NULL OR expires_at <= now() OR last_seen_at <= now() - ${ms(idleMs)})`);
      return result.rowCount ?? 0;
    },

    issueToken({ customerId, purpose, tokenHash, lifetimeMs }) {
      return orm.transaction(async (tx) => {
        // Only the newest link of each kind works: earlier ones are retired.
        await tx.execute(sql`
          UPDATE customer_tokens SET used_at = now()
          WHERE customer_id = ${customerId}::uuid AND purpose = ${purpose}::customer_token_purpose AND used_at IS NULL`);
        await tx.execute(sql`
          INSERT INTO customer_tokens (customer_id, purpose, token_hash, expires_at)
          VALUES (${customerId}::uuid, ${purpose}::customer_token_purpose, ${tokenHash}, now() + ${ms(lifetimeMs)})`);
      });
    },

    async peekToken(tokenHash, purpose) {
      const [row] = await rows(sql`
        SELECT customer_id FROM customer_tokens
        WHERE token_hash = ${tokenHash} AND purpose = ${purpose}::customer_token_purpose
          AND used_at IS NULL AND expires_at > now()`);
      return row === undefined ? null : text(row.customer_id);
    },

    async consumeToken(tokenHash, purpose) {
      const [row] = await rows(sql`
        UPDATE customer_tokens SET used_at = now()
        WHERE token_hash = ${tokenHash} AND purpose = ${purpose}::customer_token_purpose
          AND used_at IS NULL AND expires_at > now()
        RETURNING customer_id`);
      return row === undefined ? null : text(row.customer_id);
    },

    async throttleBlockedUntil(key) {
      const [row] = await rows(sql`
        SELECT blocked_until FROM auth_throttles WHERE key = ${key} AND blocked_until > now()`);
      return row === undefined ? null : time(row.blocked_until);
    },

    async throttleHit(key, { limit, windowMs, blockMs }) {
      const fresh = sql`auth_throttles.window_started_at <= now() - ${ms(windowMs)}`;
      const attempts = sql`CASE WHEN ${fresh} THEN 1 ELSE auth_throttles.attempts + 1 END`;
      const [row] = await rows(sql`
        INSERT INTO auth_throttles (key, attempts, window_started_at, blocked_until)
        VALUES (${key}, 1, now(), CASE WHEN 1 >= ${limit} THEN now() + ${ms(blockMs)} END)
        ON CONFLICT (key) DO UPDATE SET
          attempts = ${attempts},
          window_started_at = CASE WHEN ${fresh} THEN now() ELSE auth_throttles.window_started_at END,
          blocked_until = CASE WHEN ${attempts} >= ${limit} THEN now() + ${ms(blockMs)}
                               ELSE auth_throttles.blocked_until END
        RETURNING blocked_until`);
      const until = row === undefined ? null : maybeTime(row.blocked_until);
      return until !== null && until.getTime() > Date.now() ? until : null;
    },

    async throttleClear(key) {
      await orm.execute(sql`DELETE FROM auth_throttles WHERE key = ${key}`);
    },

    async recordEvent(customerId, type, details = {}) {
      await orm.execute(sql`
        INSERT INTO customer_security_events (customer_id, type, details)
        VALUES (${customerId}::uuid, ${type}::security_event_type, ${JSON.stringify(details)}::jsonb)`);
    },

    async cleanup({ idleMs, eventRetentionDays }) {
      const count = async (query: SQL): Promise<number> => (await orm.execute(query)).rowCount ?? 0;
      return {
        sessions: await count(sql`
          DELETE FROM customer_sessions
          WHERE revoked_at IS NOT NULL OR expires_at <= now() OR last_seen_at <= now() - ${ms(idleMs)}`),
        tokens: await count(sql`
          DELETE FROM customer_tokens WHERE used_at IS NOT NULL OR expires_at <= now()`),
        throttles: await count(sql`
          DELETE FROM auth_throttles
          WHERE (blocked_until IS NULL OR blocked_until <= now()) AND window_started_at <= now() - interval '1 day'`),
        events: await count(sql`
          DELETE FROM customer_security_events WHERE created_at <= now() - ${eventRetentionDays}::int * interval '1 day'`),
      };
    },
  };
}
