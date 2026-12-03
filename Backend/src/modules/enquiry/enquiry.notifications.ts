import type pg from "pg";

import { MailUnavailableError, type Mailer, type MailMessage } from "../../lib/mailer.ts";

/*
 * Delivers the studio's "new enquiry" notifications from the outbox
 * (`enquiry_notifications`, filled by a trigger in the same transaction as
 * each enquiry). Run by the operator command, never by the API: it reads
 * enquiries, which the API's runtime role cannot.
 *
 * Each notification is claimed with FOR UPDATE SKIP LOCKED and settled in its
 * own transaction, so two dispatchers running at once never send the same one.
 * Delivery is at least once: if the process stops between the provider
 * accepting a message and the row being marked sent, that one message is sent
 * again on the next run. The notification's ID travels with it as an
 * idempotency key, so a provider that supports one can drop the repeat.
 *
 * Failures never touch the enquiry. A failed attempt is recorded (its error
 * class only, never content) and retried later, backing off; after
 * MAX_ATTEMPTS it is marked `failed` and waits for an operator.
 */

/** Minutes to wait after the 1st, 2nd, … failed attempt. */
export const BACKOFF_MINUTES = [1, 5, 15, 60, 180, 360, 720, 1440] as const;
export const MAX_ATTEMPTS = BACKOFF_MINUTES.length;

export interface DispatchReport {
  sent: number;
  /** Failed this run and scheduled to try again. */
  retrying: number;
  /** Failed for the last time this run; needs an operator. */
  failed: number;
  /** Still pending after this run (not yet due, or not attempted). */
  waiting: number;
  /** Why nothing could be attempted, when that is the case. */
  blocked: "no_recipient" | "no_provider" | "provider_refused" | "provider_busy" | null;
}

export interface DispatchOptions {
  /** The studio's inbox. Without one, nothing is attempted and nothing changes. */
  recipient: string | null;
  /** At most this many notifications per run. */
  limit?: number;
}

interface DueNotification {
  id: string;
  attempts: number;
  reference: string;
  name: string;
  email: string;
  project_type: string;
  location: string | null;
  timeline: string | null;
  budget: string | null;
  preferred_contact: string;
  phone: string | null;
  message: string | null;
  request_type: string;
  services: string[];
  property_size: string | null;
  preferred_date: string | null;
  preferred_time: string | null;
  created_at: Date;
}

const PROJECT_TYPES: Record<string, string> = {
  residential: "A home",
  hospitality: "Hospitality: a hotel, restaurant or bar",
  workplace: "A workplace",
  retail: "A shop or showroom",
  other: "Something else",
};

const TIMELINES: Record<string, string> = {
  undecided: "Not decided",
  within_3_months: "Within three months",
  "3_to_6_months": "In three to six months",
  "6_to_12_months": "In six to twelve months",
  over_12_months: "In more than a year",
};

/** What was asked for, in the studio's notification. A project enquiry has no entry. */
export const REQUEST_LABELS: Record<string, string> = {
  design_consultation: "Design consultation",
  site_visit: "Property or site visit",
  studio_appointment: "Studio appointment",
  online_consultation: "Online consultation",
};

export const SERVICE_LABELS: Record<string, string> = {
  residential_design: "Residential interior design",
  commercial_design: "Commercial interior design",
  renovation: "Renovation or space transformation",
  interior_architecture: "Interior architecture",
  space_planning: "Space planning",
  furniture_lighting_styling: "Furniture, lighting and styling",
};

export const PROPERTY_SIZE_LABELS: Record<string, string> = {
  under_500: "Under 500 sq ft",
  "500_to_1000": "500 to 1,000 sq ft",
  "1000_to_2000": "1,000 to 2,000 sq ft",
  "2000_to_4000": "2,000 to 4,000 sq ft",
  over_4000: "Over 4,000 sq ft",
  not_sure: "Not sure yet",
};

const BLOCKED_BY = {
  not_configured: "no_provider",
  refused: "provider_refused",
  busy: "provider_busy",
} as const satisfies Record<MailUnavailableError["reason"], DispatchReport["blocked"]>;

const utc = (date: Date): string => `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;

/** The studio's notification: plain text, everything the sender gave, nothing else. */
export function renderStudioNotification(
  notification: DueNotification,
  recipient: string,
): MailMessage {
  const contact =
    notification.preferred_contact === "phone"
      ? `Phone, ${notification.phone ?? "(no number)"}`
      : notification.phone === null
        ? "Email"
        : `Email (phone also given: ${notification.phone})`;
  const where = notification.location ?? "location not given";
  const request = REQUEST_LABELS[notification.request_type];
  // A consultation request says what it is about; "something else" would only be noise beside it.
  const space =
    request !== undefined && notification.project_type === "other"
      ? (SERVICE_LABELS[notification.services[0] ?? ""] ?? "Interior design")
      : (PROJECT_TYPES[notification.project_type] ?? notification.project_type);
  const consultation =
    request === undefined
      ? []
      : [
          `Asked for: ${request}`,
          `Preferred date: ${
            notification.preferred_date === null
              ? "Not given"
              : `${notification.preferred_date}, ${
                  notification.preferred_time === null
                    ? "any time"
                    : `${notification.preferred_time} IST`
                }`
          }`,
          "This is a request. No appointment exists until the studio confirms one.",
          `Services: ${notification.services.map((item) => SERVICE_LABELS[item] ?? item).join(", ") || "Not given"}`,
          `Property size: ${PROPERTY_SIZE_LABELS[notification.property_size ?? ""] ?? "Not given"}`,
        ];
  return {
    to: recipient,
    replyTo: notification.email,
    idempotencyKey: notification.id,
    subject: `${request === undefined ? "New enquiry" : `${request} requested`} ${notification.reference}: ${space}, ${where}`,
    text: [
      `${request === undefined ? "A project enquiry" : "A consultation request"} was received through the website on ${utc(notification.created_at)}.`,
      "",
      `Reference: ${notification.reference}`,
      ...consultation,
      `Name: ${notification.name}`,
      `Email: ${notification.email}`,
      `Preferred contact: ${contact}`,
      `Kind of space: ${space}`,
      `Location: ${where}`,
      `Timing: ${notification.timeline === null ? "Not given" : (TIMELINES[notification.timeline] ?? notification.timeline)}`,
      `Budget: ${notification.budget ?? "Not given"}`,
      "",
      "About the project:",
      notification.message ?? "(no description given)",
      "",
      `Replying to this email writes to ${notification.name} at ${notification.email}.`,
      `The full record: npm run enquiries -- show ${notification.reference}`,
    ].join("\n"),
  };
}

async function countPending(pool: pg.Pool): Promise<number> {
  const { rows } = await pool.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM enquiry_notifications WHERE status = 'pending'",
  );
  return rows[0]?.n ?? 0;
}

/** Sends due notifications. Never throws for a delivery failure; throws only for database errors. */
export async function dispatchEnquiryNotifications(
  pool: pg.Pool,
  mailer: Mailer,
  { recipient, limit = 50 }: DispatchOptions,
): Promise<DispatchReport> {
  const report: DispatchReport = { sent: 0, retrying: 0, failed: 0, waiting: 0, blocked: null };
  if (recipient === null) {
    return { ...report, waiting: await countPending(pool), blocked: "no_recipient" };
  }
  if (mailer.transport === "disabled") {
    return { ...report, waiting: await countPending(pool), blocked: "no_provider" };
  }

  for (let handled = 0; handled < limit; handled += 1) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const { rows } = await client.query<DueNotification>(
        `SELECT n.id, n.attempts, e.reference, e.name, e.email, e.project_type::text,
                e.location, e.timeline::text, e.budget, e.preferred_contact::text,
                e.phone, e.message, e.created_at,
                e.request_type::text, e.services::text[], e.property_size::text,
                to_char(e.preferred_date, 'YYYY-MM-DD') AS preferred_date,
                to_char(e.preferred_time, 'HH24:MI') AS preferred_time
           FROM enquiry_notifications n
           JOIN enquiries e ON e.id = n.enquiry_id
          -- Compared at the column's own precision: storing now() in milliseconds may round it up.
          WHERE n.status = 'pending' AND n.next_attempt_at <= now()::timestamptz(3)
          ORDER BY n.next_attempt_at, n.created_at
          LIMIT 1
          FOR UPDATE OF n SKIP LOCKED`,
      );
      const due = rows[0];
      if (due === undefined) {
        await client.query("COMMIT");
        break;
      }

      try {
        await mailer.send(renderStudioNotification(due, recipient));
      } catch (error) {
        if (error instanceof MailUnavailableError) {
          // Not this notification's fault. Leave it exactly as it was, with no attempt counted,
          // and stop: every other message would meet the same refusal.
          await client.query("ROLLBACK");
          return {
            ...report,
            waiting: await countPending(pool),
            blocked: BLOCKED_BY[error.reason],
          };
        }
        const attempts = due.attempts + 1;
        const final = attempts >= MAX_ATTEMPTS;
        await client.query(
          `UPDATE enquiry_notifications
              SET attempts = $2,
                  status = $3::enquiry_notification_status,
                  last_error = $4,
                  next_attempt_at = now() + make_interval(mins => $5::int)
            WHERE id = $1`,
          [
            due.id,
            attempts,
            final ? "failed" : "pending",
            (error instanceof Error ? error.name : "Error").slice(0, 200),
            BACKOFF_MINUTES[Math.min(attempts, BACKOFF_MINUTES.length) - 1] ?? 1440,
          ],
        );
        await client.query("COMMIT");
        if (final) report.failed += 1;
        else report.retrying += 1;
        continue;
      }

      await client.query(
        `UPDATE enquiry_notifications
            SET status = 'sent', sent_at = now(), attempts = attempts + 1, last_error = NULL
          WHERE id = $1`,
        [due.id],
      );
      await client.query("COMMIT");
      report.sent += 1;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
  return { ...report, waiting: await countPending(pool) };
}

/** Makes `failed` notifications pending again, due now. Returns how many. */
export async function retryFailedNotifications(pool: pg.Pool): Promise<number> {
  const result = await pool.query(
    `UPDATE enquiry_notifications
        SET status = 'pending', attempts = 0, next_attempt_at = now()
      WHERE status = 'failed'`,
  );
  return result.rowCount ?? 0;
}
