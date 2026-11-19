import type {
  CustomerRecord,
  IdentityRepository,
  SessionRecord,
  ThrottleRule,
} from "../../db/repositories/identity.repository.ts";
import { AppError, RateLimitedError, ValidationError } from "../../lib/errors.ts";
import type { Logger } from "../../lib/logger.ts";
import { MailUnavailableError, type Mailer } from "../../lib/mailer.ts";
import { hashPassword, passwordProblems, verifyAgainstDecoy, verifyPassword } from "./password.ts";
import { identifierKey, newToken, sha256Hex, TOKEN_PATTERN } from "./secrets.ts";

/*
 * Customer identity: registration, sign-in, sessions, profile, password
 * changes, email verification and password reset.
 *
 * Rules that hold throughout:
 * - Every successful sign-in issues a brand-new session token; a token the
 *   browser already had is revoked, never upgraded (no session fixation).
 * - Sign-in failures say only "email or password is incorrect", whether the
 *   address exists, the password is wrong or the account is disabled, and an
 *   unknown address costs the same Argon2id work as a real one.
 * - Attempts are counted per email address (hashed) and, when the client's
 *   address is trustworthy (TRUST_PROXY), per client. Limits block for a
 *   while rather than for ever, so they cannot be used to lock an owner out
 *   permanently.
 * - Changing or resetting a password ends every other session.
 * - Nothing secret is logged: no passwords, tokens or email addresses.
 */

export interface IdentityPolicy {
  idleMs: number;
  absoluteMs: number;
  /** Concurrent sessions per customer; the oldest is signed out beyond this. */
  maxSessions: number;
  /** A session's last-seen time is written at most this often. */
  touchIntervalMs: number;
  verificationLifetimeMs: number;
  resetLifetimeMs: number;
  /** For links in emails. */
  publicSiteUrl: string;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const DEFAULT_POLICY: Omit<IdentityPolicy, "idleMs" | "absoluteMs" | "publicSiteUrl"> = {
  maxSessions: 10,
  touchIntervalMs: 5 * MINUTE,
  verificationLifetimeMs: 24 * HOUR,
  resetLifetimeMs: 30 * MINUTE,
};

export const THROTTLES = {
  signInPerAddress: { limit: 5, windowMs: 15 * MINUTE, blockMs: 15 * MINUTE },
  signInPerClient: { limit: 50, windowMs: 15 * MINUTE, blockMs: 15 * MINUTE },
  registerPerAddress: { limit: 5, windowMs: HOUR, blockMs: HOUR },
  registerPerClient: { limit: 10, windowMs: HOUR, blockMs: HOUR },
  resetPerAddress: { limit: 3, windowMs: HOUR, blockMs: HOUR },
  resetPerClient: { limit: 20, windowMs: HOUR, blockMs: HOUR },
  verificationPerCustomer: { limit: 3, windowMs: HOUR, blockMs: HOUR },
  passwordPerCustomer: { limit: 5, windowMs: 15 * MINUTE, blockMs: 15 * MINUTE },
} as const satisfies Record<string, ThrottleRule>;

/** The client's address, only when a trusted proxy supplied it; otherwise null. */
export interface ClientContext {
  clientAddress: string | null;
}

export interface Authenticated {
  customer: CustomerRecord;
  session: SessionRecord;
}

export interface IssuedSession {
  customer: CustomerRecord;
  token: string;
  expiresAt: Date;
}

export interface IdentityService {
  register(
    input: { email: string; password: string; name?: string | null },
    client: ClientContext,
  ): Promise<IssuedSession>;
  signIn(
    input: { email: string; password: string },
    client: ClientContext,
    presentedToken: string | null,
  ): Promise<IssuedSession>;
  /** The live session for a cookie value, or null. Refreshes the idle timer at most every few minutes. */
  authenticate(token: string): Promise<Authenticated | null>;
  /** Ends the session if it exists; safe to repeat. */
  signOut(token: string): Promise<void>;
  signOutOthers(auth: Authenticated): Promise<number>;
  account(auth: Authenticated): Promise<{ customer: CustomerRecord; liveSessions: number }>;
  updateProfile(auth: Authenticated, profile: { name: string | null }): Promise<CustomerRecord>;
  changePassword(
    auth: Authenticated,
    input: { currentPassword: string; newPassword: string },
  ): Promise<IssuedSession>;
  sendEmailVerification(auth: Authenticated): Promise<"sent" | "already-verified">;
  confirmEmail(token: string): Promise<void>;
  /** Always resolves the same way, whether or not the address has an account. */
  requestPasswordReset(email: string, client: ClientContext): Promise<void>;
  resetPassword(token: string, password: string): Promise<void>;
  /** For tests and shutdown: resolves when background work (emails) has finished. */
  settled(): Promise<void>;
}

const invalidCredentials = (): AppError =>
  new AppError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
const invalidLink = (): AppError =>
  new AppError(400, "INVALID_TOKEN", "This link is invalid or has expired. Request a new one.");

export function createIdentityService(
  repository: IdentityRepository,
  mailer: Mailer,
  policy: IdentityPolicy,
  logger: Logger,
): IdentityService {
  const pending = new Set<Promise<void>>();

  /** Runs work after the response, so its duration reveals nothing; failures are logged without secrets. */
  function background(label: string, work: () => Promise<void>): void {
    const task = work()
      .catch((error: unknown) => {
        const reason =
          error instanceof MailUnavailableError ? "mail unavailable" : (error as Error).name;
        logger.error({ task: label, reason }, "Background identity task failed");
      })
      .finally(() => pending.delete(task));
    pending.add(task);
  }

  const clientKey = (scope: string, client: ClientContext): string | null =>
    client.clientAddress === null
      ? null
      : `${scope}:client:${sha256Hex(client.clientAddress).slice(0, 32)}`;

  /** Throws 429 if any of the keys is currently blocked. */
  async function assertNotBlocked(keys: (string | null)[]): Promise<void> {
    for (const key of keys) {
      if (key === null) continue;
      const until = await repository.throttleBlockedUntil(key);
      if (until !== null) throw new RateLimitedError((until.getTime() - Date.now()) / 1000);
    }
  }

  async function hit(entries: [string | null, ThrottleRule][]): Promise<void> {
    for (const [key, rule] of entries) if (key !== null) await repository.throttleHit(key, rule);
  }

  async function issueSession(customer: CustomerRecord): Promise<IssuedSession> {
    const { token, hash } = newToken();
    await repository.deleteEndedSessions(customer.id, policy.idleMs);
    const session = await repository.createSession({
      customerId: customer.id,
      tokenHash: hash,
      absoluteMs: policy.absoluteMs,
      maxSessions: policy.maxSessions,
    });
    return { customer, token, expiresAt: session.expiresAt };
  }

  function link(path: string, token: string): string {
    // In the fragment: browsers never send it to a server, so it cannot reach access logs or Referer headers.
    return `${policy.publicSiteUrl}${path}#token=${token}`;
  }

  async function mailVerification(customer: CustomerRecord): Promise<void> {
    const { token, hash } = newToken();
    await repository.issueToken({
      customerId: customer.id,
      purpose: "email_verification",
      tokenHash: hash,
      lifetimeMs: policy.verificationLifetimeMs,
    });
    await mailer.send({
      to: customer.email,
      subject: "Confirm your email address",
      text: [
        "Confirm the email address for your account by opening this link:",
        "",
        link("/account/verify-email", token),
        "",
        "The link works once and expires in 24 hours. If you did not create an account, ignore this email.",
      ].join("\n"),
    });
    await repository.recordEvent(customer.id, "email_verification_sent");
  }

  function policyCheck(field: string, password: string, email: string): void {
    const problems = passwordProblems(password, email);
    if (problems.length > 0) {
      throw new ValidationError(problems.map((message) => ({ path: field, message })));
    }
  }

  return {
    async register({ email, password, name = null }, client) {
      const addressKey = `register:address:${identifierKey(email)}`;
      const perClient = clientKey("register", client);
      await assertNotBlocked([addressKey, perClient]);
      policyCheck("password", password, email);

      const passwordHash = await hashPassword(password);
      const customer = await repository.createCustomer({ email, name, passwordHash });
      await hit([
        [addressKey, THROTTLES.registerPerAddress],
        [perClient, THROTTLES.registerPerClient],
      ]);
      if (customer === null) {
        // Registration necessarily reveals that an address is taken; it is throttled
        // per address and per client. Sign-in and password reset reveal nothing.
        throw new AppError(409, "EMAIL_TAKEN", "An account already exists for this email address.");
      }
      const issued = await issueSession(customer);
      await repository.recordEvent(customer.id, "signed_in", { via: "registration" });
      background("registration email", () => mailVerification(customer));
      return issued;
    },

    async signIn({ email, password }, client, presentedToken) {
      const addressKey = `sign-in:address:${identifierKey(email)}`;
      const perClient = clientKey("sign-in", client);
      try {
        await assertNotBlocked([addressKey, perClient]);
      } catch (error) {
        await repository.recordEvent(null, "sign_in_throttled");
        throw error;
      }

      const found = await repository.findByEmail(email);
      let reason: "unknown" | "password" | "inactive" | null = null;
      if (found?.passwordHash == null) {
        await verifyAgainstDecoy(password);
        reason = "unknown";
      } else {
        const check = await verifyPassword(password, found.passwordHash);
        if (!check.valid) reason = "password";
        else if (found.status !== "active") reason = "inactive";
        else if (check.needsRehash)
          await repository.setPassword(found.id, await hashPassword(password));
      }

      if (reason !== null || found === null) {
        await hit([
          [addressKey, THROTTLES.signInPerAddress],
          [perClient, THROTTLES.signInPerClient],
        ]);
        await repository.recordEvent(found?.id ?? null, "sign_in_failed", {
          reason: reason ?? "unknown",
        });
        throw invalidCredentials();
      }

      await repository.throttleClear(addressKey);
      // A token the browser already held is ended, never upgraded: a fresh one is issued.
      if (presentedToken !== null && TOKEN_PATTERN.test(presentedToken)) {
        await repository.revokeSessionByToken(sha256Hex(presentedToken), "rotated");
      }
      const customer: CustomerRecord = {
        id: found.id,
        email: found.email,
        status: found.status,
        name: found.name,
        emailVerifiedAt: found.emailVerifiedAt,
        createdAt: found.createdAt,
      };
      const issued = await issueSession(customer);
      await repository.recordEvent(customer.id, "signed_in");
      return issued;
    },

    async authenticate(token) {
      if (!TOKEN_PATTERN.test(token)) return null;
      const live = await repository.findLiveSession(sha256Hex(token), policy.idleMs);
      if (live === null) return null;
      if (Date.now() - live.session.lastSeenAt.getTime() > policy.touchIntervalMs) {
        await repository.touchSession(live.session.id);
      }
      return live;
    },

    async signOut(token) {
      if (!TOKEN_PATTERN.test(token)) return;
      const customerId = await repository.revokeSessionByToken(sha256Hex(token), "signed_out");
      if (customerId !== null) await repository.recordEvent(customerId, "signed_out");
    },

    async signOutOthers({ customer, session }) {
      const ended = await repository.revokeSessions(
        customer.id,
        "signed_out_elsewhere",
        session.id,
      );
      await repository.recordEvent(customer.id, "signed_out_elsewhere", { sessions: ended });
      return ended;
    },

    async account({ customer }) {
      return {
        customer,
        liveSessions: await repository.countLiveSessions(customer.id, policy.idleMs),
      };
    },

    async updateProfile({ customer }, { name }) {
      const updated = await repository.setName(customer.id, name);
      if (updated === null) throw new AppError(401, "UNAUTHENTICATED", "Sign in to continue.");
      await repository.recordEvent(customer.id, "profile_updated", { fields: "name" });
      return updated;
    },

    async changePassword({ customer, session }, { currentPassword, newPassword }) {
      const key = `password:customer:${customer.id}`;
      await assertNotBlocked([key]);
      const stored = await repository.passwordHash(customer.id);
      const check =
        stored === null ? { valid: false } : await verifyPassword(currentPassword, stored);
      if (!check.valid) {
        await repository.throttleHit(key, THROTTLES.passwordPerCustomer);
        throw new ValidationError([
          { path: "currentPassword", message: "Your current password is incorrect." },
        ]);
      }
      policyCheck("newPassword", newPassword, customer.email);
      await repository.setPassword(customer.id, await hashPassword(newPassword));
      await repository.throttleClear(key);
      await repository.revokeSessions(customer.id, "password_changed", session.id);
      await repository.revokeSession(session.id, "rotated");
      await repository.recordEvent(customer.id, "password_changed");
      background("password-changed email", () =>
        mailer.send({
          to: customer.email,
          subject: "Your password was changed",
          text: "The password for your account was just changed, and every other device was signed out. If this was not you, reset your password now.",
        }),
      );
      return issueSession(customer);
    },

    async sendEmailVerification({ customer }) {
      if (customer.emailVerifiedAt !== null) return "already-verified";
      const key = `verification:customer:${customer.id}`;
      await assertNotBlocked([key]);
      await repository.throttleHit(key, THROTTLES.verificationPerCustomer);
      try {
        await mailVerification(customer);
      } catch (error) {
        if (error instanceof MailUnavailableError) {
          throw new AppError(503, "MAIL_UNAVAILABLE", "Email cannot be sent at the moment.");
        }
        throw error;
      }
      return "sent";
    },

    async confirmEmail(token) {
      if (!TOKEN_PATTERN.test(token)) throw invalidLink();
      const customerId = await repository.consumeToken(sha256Hex(token), "email_verification");
      const customer = customerId === null ? null : await repository.findById(customerId);
      if (customer?.status !== "active") throw invalidLink();
      await repository.markEmailVerified(customer.id);
      await repository.recordEvent(customer.id, "email_verified");
    },

    async requestPasswordReset(email, client) {
      const addressKey = `reset:address:${identifierKey(email)}`;
      const perClient = clientKey("reset", client);
      const blocked =
        (await repository.throttleBlockedUntil(addressKey)) !== null ||
        (perClient !== null && (await repository.throttleBlockedUntil(perClient)) !== null);
      await hit([
        [addressKey, THROTTLES.resetPerAddress],
        [perClient, THROTTLES.resetPerClient],
      ]);
      if (blocked) return;
      // The lookup and the email happen after the response, so timing says nothing.
      background("password reset", async () => {
        const customer = await repository.findByEmail(email);
        if (customer?.status !== "active" || customer.passwordHash === null) return;
        const { token, hash } = newToken();
        await repository.issueToken({
          customerId: customer.id,
          purpose: "password_reset",
          tokenHash: hash,
          lifetimeMs: policy.resetLifetimeMs,
        });
        await repository.recordEvent(customer.id, "password_reset_requested");
        await mailer.send({
          to: customer.email,
          subject: "Reset your password",
          text: [
            "Choose a new password for your account by opening this link:",
            "",
            link("/account/reset-password", token),
            "",
            "The link works once and expires in 30 minutes. If you did not ask for this, ignore this email: your password has not changed.",
          ].join("\n"),
        });
      });
    },

    async resetPassword(token, password) {
      if (!TOKEN_PATTERN.test(token)) throw invalidLink();
      const hash = sha256Hex(token);
      const customerId = await repository.peekToken(hash, "password_reset");
      const customer = customerId === null ? null : await repository.findById(customerId);
      if (customer?.status !== "active") throw invalidLink();
      // Checked before the link is used up, so a refused password can be retried with it.
      policyCheck("password", password, customer.email);
      const passwordHash = await hashPassword(password);
      if ((await repository.consumeToken(hash, "password_reset")) !== customer.id)
        throw invalidLink();
      await repository.setPassword(customer.id, passwordHash);
      // The link proved control of the inbox.
      await repository.markEmailVerified(customer.id);
      await repository.revokeSessions(customer.id, "password_reset");
      await repository.throttleClear(`sign-in:address:${identifierKey(customer.email)}`);
      await repository.recordEvent(customer.id, "password_reset_completed");
    },

    async settled() {
      await Promise.all([...pending]);
    },
  };
}
