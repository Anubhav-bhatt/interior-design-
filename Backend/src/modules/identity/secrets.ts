import { createHash, randomBytes } from "node:crypto";

/*
 * Opaque tokens for sessions and emailed links. A token is 32 random bytes
 * (256 bits) from the operating system's CSPRNG, written as base64url. Only
 * its SHA-256 digest is stored, so a copy of the database cannot be used to
 * sign in or to complete a password reset.
 */

/** 32 bytes as unpadded base64url. */
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export interface IssuedToken {
  /** Goes to the client (cookie or email) exactly once. */
  token: string;
  /** Goes to the database. */
  hash: string;
}

export function newToken(): IssuedToken {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: sha256Hex(token) };
}

/** Throttle and event keys for an email address, without storing the address itself. */
export function identifierKey(email: string): string {
  return sha256Hex(`identity:${email}`).slice(0, 32);
}
