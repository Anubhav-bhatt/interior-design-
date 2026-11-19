import { sql } from "drizzle-orm";
import {
  char,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import { id, timestamps, timestamptz } from "./columns.ts";

/*
 * Customer identity (Phase 06).
 *
 * Profile, credentials, sessions and one-time tokens live in separate tables:
 * reading a profile never touches a password hash, and a future credential
 * type (a verified phone number, a passkey) is a new table rather than new
 * nullable columns. Secrets are never stored: passwords as Argon2id PHC
 * strings, session and one-time tokens as SHA-256 digests of random values.
 */

/**
 * `active` may sign in. `disabled` may not, and can be re-enabled. `closed` is
 * final: a trigger (migration 0006) refuses any change away from it.
 */
export const customerStatus = pgEnum("customer_status", ["active", "disabled", "closed"]);

export const customerTokenPurpose = pgEnum("customer_token_purpose", [
  "email_verification",
  "password_reset",
]);

/** Why a session ended before it expired. */
export const sessionEndReason = pgEnum("session_end_reason", [
  "signed_out",
  "signed_out_elsewhere",
  "rotated",
  "password_changed",
  "password_reset",
  "session_limit",
]);

/** Security-relevant account events. Details never contain secrets. */
export const securityEventType = pgEnum("security_event_type", [
  "registered",
  "signed_in",
  "sign_in_failed",
  "sign_in_throttled",
  "signed_out",
  "signed_out_elsewhere",
  "password_changed",
  "password_reset_requested",
  "password_reset_completed",
  "email_verification_sent",
  "email_verified",
  "profile_updated",
]);

/** SHA-256 digests are stored as 64 lowercase hex characters. */
const SHA256_HEX = "^[0-9a-f]{64}$";

export const customers = pgTable(
  "customers",
  {
    id: id(),
    /** The sign-in identity, normalised (trimmed, lower-cased) before it is stored. */
    email: text("email").notNull(),
    status: customerStatus("status").notNull().default("active"),
    /** Optional; the only personal detail collected besides the email address. */
    name: text("name"),
    emailVerifiedAt: timestamptz("email_verified_at"),
    ...timestamps(),
  },
  (t) => [
    unique("customers_email_unique").on(t.email),
    check(
      "customers_email_normalised",
      sql`${t.email} = lower(btrim(${t.email})) AND char_length(${t.email}) BETWEEN 3 AND 254 AND strpos(${t.email}, '@') > 1`,
    ),
    check(
      "customers_name_length",
      sql`${t.name} IS NULL OR char_length(${t.name}) BETWEEN 1 AND 80`,
    ),
    check("customers_updated_not_before_created", sql`${t.updatedAt} >= ${t.createdAt}`),
  ],
);

export const customerCredentials = pgTable(
  "customer_credentials",
  {
    customerId: uuid("customer_id")
      .primaryKey()
      .references(() => customers.id, { onDelete: "cascade" }),
    /** Argon2id in PHC string format; never a plaintext or reversible value. */
    passwordHash: text("password_hash").notNull(),
    passwordChangedAt: timestamptz("password_changed_at").notNull().defaultNow(),
    ...timestamps(),
  },
  (t) => [
    check(
      "customer_credentials_argon2id",
      sql`${t.passwordHash} LIKE '$argon2id$%' AND char_length(${t.passwordHash}) <= 256`,
    ),
  ],
);

export const customerSessions = pgTable(
  "customer_sessions",
  {
    id: id(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    /** SHA-256 of the cookie value. The cookie value itself is never stored. */
    tokenHash: char("token_hash", { length: 64 }).notNull(),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
    /** Advanced (at most every few minutes) while the session is used: the idle timeout counts from here. */
    lastSeenAt: timestamptz("last_seen_at").notNull().defaultNow(),
    /** The absolute limit, whatever the activity. */
    expiresAt: timestamptz("expires_at").notNull(),
    revokedAt: timestamptz("revoked_at"),
    revokedReason: sessionEndReason("revoked_reason"),
  },
  (t) => [
    unique("customer_sessions_token_hash_unique").on(t.tokenHash),
    check(
      "customer_sessions_token_hash_format",
      sql`${t.tokenHash} ~ ${sql.raw(`'${SHA256_HEX}'`)}`,
    ),
    check("customer_sessions_expiry_after_start", sql`${t.expiresAt} > ${t.createdAt}`),
    check(
      "customer_sessions_revocation_complete",
      sql`(${t.revokedAt} IS NULL) = (${t.revokedReason} IS NULL)`,
    ),
    index("customer_sessions_customer_idx").on(t.customerId),
    index("customer_sessions_expires_idx").on(t.expiresAt),
  ],
);

export const customerTokens = pgTable(
  "customer_tokens",
  {
    id: id(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    purpose: customerTokenPurpose("purpose").notNull(),
    /** SHA-256 of the value sent by email. */
    tokenHash: char("token_hash", { length: 64 }).notNull(),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
    expiresAt: timestamptz("expires_at").notNull(),
    /** Set when used, or when a newer token of the same purpose replaces it. */
    usedAt: timestamptz("used_at"),
  },
  (t) => [
    unique("customer_tokens_token_hash_unique").on(t.tokenHash),
    check("customer_tokens_token_hash_format", sql`${t.tokenHash} ~ ${sql.raw(`'${SHA256_HEX}'`)}`),
    check("customer_tokens_expiry_after_issue", sql`${t.expiresAt} > ${t.createdAt}`),
    index("customer_tokens_customer_purpose_idx").on(t.customerId, t.purpose),
  ],
);

/**
 * Attempt counters for brute-force protection, kept in PostgreSQL (no Redis).
 * Keys are hashed identifiers ("login:email:<sha256>"), never raw addresses.
 */
export const authThrottles = pgTable(
  "auth_throttles",
  {
    key: text("key").primaryKey(),
    attempts: integer("attempts").notNull().default(0),
    windowStartedAt: timestamptz("window_started_at").notNull().defaultNow(),
    blockedUntil: timestamptz("blocked_until"),
    updatedAt: timestamptz("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check("auth_throttles_key_length", sql`char_length(${t.key}) BETWEEN 1 AND 200`),
    check("auth_throttles_attempts_nonnegative", sql`${t.attempts} >= 0`),
  ],
);

/** Append-only from the API's point of view (it may insert, not read or change). */
export const customerSecurityEvents = pgTable(
  "customer_security_events",
  {
    id: id(),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
    type: securityEventType("type").notNull(),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
    /** Small, non-secret context such as a reason code. */
    details: jsonb("details").notNull().default({}),
  },
  (t) => [
    check(
      "customer_security_events_details_object",
      sql`jsonb_typeof(${t.details}) = 'object' AND pg_column_size(${t.details}) <= 2048`,
    ),
    index("customer_security_events_customer_idx").on(t.customerId, t.createdAt),
  ],
);
