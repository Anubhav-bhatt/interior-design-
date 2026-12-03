import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

/*
 * Outgoing email, behind one interface so the provider can change.
 *
 * - `outbox` (development and tests): writes each message to a file (mode
 *   0600) in a git-ignored folder instead of sending it; `npm run mail:latest`
 *   prints the newest one. Production refuses it at startup (config/env.ts),
 *   so a link that grants access is never written to logs or files there.
 * - `disabled` (the production default): sends nothing.
 * - `resend` (Phase 10): delivers through Resend's HTTP API. Prepared, and
 *   used only when MAIL_TRANSPORT=resend, with its key and sender address, is
 *   set. Nothing in this repository sets it.
 */

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  /** Where replies go, when not the sender (e.g. the person who wrote an enquiry). */
  replyTo?: string;
  /**
   * Stable for one logical message across retries, so a provider that
   * supports idempotency keys can drop a duplicate send.
   */
  idempotencyKey?: string;
}

export interface Mailer {
  readonly transport: "outbox" | "disabled" | "memory" | "resend";
  send(message: MailMessage): Promise<void>;
}

/**
 * Email cannot be sent at all right now, whatever the message:
 * - `not_configured`: no provider;
 * - `refused`: the provider rejects the key or the sender's domain;
 * - `busy`: a rate or daily limit.
 * The message itself is not at fault, so callers keep it as it was.
 */
export class MailUnavailableError extends Error {
  override readonly name = "MailUnavailableError";
  readonly reason: "not_configured" | "refused" | "busy";
  constructor(message: string, reason: MailUnavailableError["reason"] = "not_configured") {
    super(message);
    this.reason = reason;
  }
}

/** This message was not accepted. Carries a status only: never the message or the provider's reply. */
export class MailDeliveryError extends Error {
  override readonly name: string;
  constructor(status: number | "network" | "timeout") {
    super(`The email provider did not accept the message (${status}).`);
    this.name = `MailDeliveryError:${status}`;
  }
}

export function createOutboxMailer(directory: string): Mailer {
  return {
    transport: "outbox",
    async send(message) {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      const file = path.join(
        directory,
        `${new Date().toISOString().replace(/[:.]/g, "-")}-${randomUUID()}.json`,
      );
      await writeFile(
        file,
        JSON.stringify({ ...message, sentAt: new Date().toISOString() }, null, 2),
        {
          mode: 0o600,
        },
      );
    },
  };
}

export function createDisabledMailer(): Mailer {
  return {
    transport: "disabled",
    send() {
      return Promise.reject(new MailUnavailableError("No email delivery provider is configured."));
    },
  };
}

export interface ResendOptions {
  apiKey: string;
  /** The verified sender, e.g. `Studio <enquiries@studio.example>`. */
  from: string;
  timeoutMs?: number;
  /** Replaced in tests, which never reach the network. */
  fetch?: typeof globalThis.fetch;
}

const RESEND_ENDPOINT = "https://api.resend.com/emails";

/**
 * Resend's HTTP API (https://resend.com/docs/api-reference/emails/send-email).
 * The idempotency key makes a retry of the same message safe: Resend drops a
 * repeat for 24 hours. Neither the message nor Resend's reply is ever put in
 * an error or a log.
 */
export function createResendMailer({
  apiKey,
  from,
  timeoutMs = 10_000,
  fetch = globalThis.fetch,
}: ResendOptions): Mailer {
  return {
    transport: "resend",
    async send(message) {
      let response: Response;
      try {
        response = await fetch(RESEND_ENDPOINT, {
          method: "POST",
          headers: {
            authorization: `Bearer ${apiKey}`,
            "content-type": "application/json",
            ...(message.idempotencyKey === undefined
              ? {}
              : { "idempotency-key": message.idempotencyKey }),
          },
          body: JSON.stringify({
            from,
            to: [message.to],
            subject: message.subject,
            text: message.text,
            ...(message.replyTo === undefined ? {} : { reply_to: message.replyTo }),
          }),
          redirect: "error",
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (error) {
        throw new MailDeliveryError(
          error instanceof Error && error.name === "TimeoutError" ? "timeout" : "network",
        );
      }
      // The reply is not used; reading it would only risk keeping it.
      await response.body?.cancel().catch(() => undefined);
      if (response.ok) return;
      if (response.status === 401 || response.status === 403) {
        throw new MailUnavailableError(
          "The email provider refused the key or the sender's domain.",
          "refused",
        );
      }
      if (response.status === 429) {
        throw new MailUnavailableError("The email provider's sending limit was reached.", "busy");
      }
      throw new MailDeliveryError(response.status);
    },
  };
}

/** What to build the mailer from (see `MailConfig` in config/env.ts). */
export type MailerSettings =
  | { transport: "outbox"; outboxDir: string }
  | { transport: "disabled" }
  | { transport: "resend"; resend: { apiKey: string; from: string } };

/** The one place a transport is chosen: the API and the operator command both use it. */
export function createMailer(settings: MailerSettings): Mailer {
  switch (settings.transport) {
    case "outbox":
      return createOutboxMailer(settings.outboxDir);
    case "resend":
      return createResendMailer(settings.resend);
    case "disabled":
      return createDisabledMailer();
  }
}

/** For tests: keeps messages in memory. */
export function createMemoryMailer(): Mailer & { messages: MailMessage[] } {
  const messages: MailMessage[] = [];
  return {
    transport: "memory",
    messages,
    send(message) {
      messages.push(message);
      return Promise.resolve();
    },
  };
}
