import { argon2, randomBytes, timingSafeEqual } from "node:crypto";

/*
 * Password hashing with Argon2id, using Node's built-in implementation (OpenSSL).
 *
 * Parameters follow the OWASP Password Storage Cheat Sheet minimum for
 * Argon2id: 19 MiB of memory, 2 passes, 1 lane. Hashes are stored as PHC
 * strings ($argon2id$v=19$m=…,t=…,p=…$salt$hash), so the parameters travel
 * with each hash and can be raised later: `needsRehash` reports hashes made
 * with weaker settings, and they are upgraded at the next successful sign-in.
 *
 * Passwords are NFKC-normalised before hashing, so the same password typed
 * on different keyboards or platforms always matches.
 */

export const ARGON2ID_PARAMETERS = { memory: 19_456, passes: 2, parallelism: 1 } as const;
const SALT_BYTES = 16;
const TAG_BYTES = 32;

/** Bounds for parameters read back from stored hashes, so a bad row cannot exhaust the server. */
const LIMITS = { memory: 262_144, passes: 10, parallelism: 8 } as const;

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

if (typeof argon2 !== "function") {
  throw new Error("This Node.js build has no crypto.argon2 (Node 24.7 or later is required).");
}

function derive(
  password: string,
  salt: Buffer,
  parameters: { memory: number; passes: number; parallelism: number },
  tagLength: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    argon2(
      "argon2id",
      {
        message: Buffer.from(password.normalize("NFKC"), "utf8"),
        nonce: salt,
        parallelism: parameters.parallelism,
        tagLength,
        memory: parameters.memory,
        passes: parameters.passes,
      },
      (error, derived) => {
        if (error) reject(error);
        else resolve(derived);
      },
    );
  });
}

const b64 = (bytes: Buffer): string => bytes.toString("base64").replace(/=+$/, "");

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const hash = await derive(password, salt, ARGON2ID_PARAMETERS, TAG_BYTES);
  const { memory, passes, parallelism } = ARGON2ID_PARAMETERS;
  return `$argon2id$v=19$m=${memory},t=${passes},p=${parallelism}$${b64(salt)}$${b64(hash)}`;
}

const PHC =
  /^\$argon2id\$v=19\$m=(\d{1,7}),t=(\d{1,2}),p=(\d{1,2})\$([A-Za-z0-9+/]{16,64})\$([A-Za-z0-9+/]{16,128})$/;

interface ParsedHash {
  memory: number;
  passes: number;
  parallelism: number;
  salt: Buffer;
  hash: Buffer;
}

function parse(phc: string): ParsedHash | null {
  const match = PHC.exec(phc);
  if (match === null) return null;
  const [, m, t, p, salt, hash] = match;
  const parsed = {
    memory: Number(m),
    passes: Number(t),
    parallelism: Number(p),
    salt: Buffer.from(salt ?? "", "base64"),
    hash: Buffer.from(hash ?? "", "base64"),
  };
  const withinLimits =
    parsed.memory >= 8 * parsed.parallelism &&
    parsed.memory <= LIMITS.memory &&
    parsed.passes >= 1 &&
    parsed.passes <= LIMITS.passes &&
    parsed.parallelism >= 1 &&
    parsed.parallelism <= LIMITS.parallelism &&
    parsed.hash.length >= 16;
  return withinLimits ? parsed : null;
}

export interface Verification {
  valid: boolean;
  /** True when the stored hash used weaker parameters than today's. */
  needsRehash: boolean;
}

/** Constant-time comparison of a password against a stored PHC string. */
export async function verifyPassword(password: string, phc: string): Promise<Verification> {
  const parsed = parse(phc);
  if (parsed === null) return { valid: false, needsRehash: false };
  const candidate = await derive(password, parsed.salt, parsed, parsed.hash.length);
  const valid = candidate.length === parsed.hash.length && timingSafeEqual(candidate, parsed.hash);
  const needsRehash =
    parsed.memory < ARGON2ID_PARAMETERS.memory ||
    parsed.passes < ARGON2ID_PARAMETERS.passes ||
    parsed.hash.length < TAG_BYTES;
  return { valid, needsRehash: valid && needsRehash };
}

/**
 * Spends the same work as checking a real password, for sign-in attempts on
 * addresses that have no account, so response times do not reveal which
 * addresses are registered.
 */
let decoy: Promise<string> | undefined;
export async function verifyAgainstDecoy(password: string): Promise<void> {
  decoy ??= hashPassword(randomBytes(24).toString("base64url"));
  await verifyPassword(password, await decoy);
}

/** A few of the most common long passwords; anything here is refused outright. */
const COMMON = new Set([
  "123456789012",
  "1234567890123",
  "12345678901234",
  "password1234",
  "password12345",
  "password123456",
  "passwordpassword",
  "qwertyuiopas",
  "qwerty123456",
  "1q2w3e4r5t6y",
  "1qaz2wsx3edc",
  "iloveyou1234",
  "welcome12345",
  "letmein12345",
  "administrator",
  "changeme1234",
  "abcdefghijkl",
  "abc123abc123",
  "football1234",
  "baseball1234",
  "princess1234",
  "sunshine1234",
  "trustno11234",
]);

/**
 * Length-based policy in line with NIST SP 800-63B: at least 12 characters,
 * no composition rules, and a refusal of passwords that are common, a single
 * repeated character, or built from the email address.
 */
export function passwordProblems(password: string, email = ""): string[] {
  const normalised = password.normalize("NFKC");
  const length = Array.from(normalised).length;
  if (length < PASSWORD_MIN_LENGTH) return [`Use at least ${PASSWORD_MIN_LENGTH} characters.`];
  if (length > PASSWORD_MAX_LENGTH) return [`Use at most ${PASSWORD_MAX_LENGTH} characters.`];
  const lower = normalised.toLowerCase();
  if (COMMON.has(lower) || /^(.)\1+$/u.test(lower)) {
    return ["This password is too common. Choose another."];
  }
  const local = email.split("@")[0]?.toLowerCase() ?? "";
  if (local.length >= 4 && lower.includes(local)) {
    return ["Do not use your email address in your password."];
  }
  return [];
}
