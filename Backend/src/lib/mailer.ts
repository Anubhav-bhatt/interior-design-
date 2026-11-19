import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

/*
 * Outgoing email.
 *
 * No delivery provider is configured in this phase. Development and tests
 * use the local outbox, which writes each message to a file (mode 0600) in a
 * git-ignored folder instead of sending it; `npm run mail:latest` prints the
 * newest one. Production refuses the outbox at startup (see config/env.ts)
 * and uses the disabled transport until a provider is added, so a link that
 * grants access is never written to logs or files on a production server.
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
  readonly transport: "outbox" | "disabled" | "memory";
  send(message: MailMessage): Promise<void>;
}

export class MailUnavailableError extends Error {
  override readonly name = "MailUnavailableError";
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
