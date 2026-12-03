import type pg from "pg";

/*
 * What the studio's operator command (`npm run enquiries`) can do with stored
 * enquiries: list them, read one, change its workflow status, export them.
 * These run with the migration role from a terminal, never through the API:
 * there is no HTTP route that reads an enquiry, and the API's runtime role
 * could not read one if there were.
 */

export const ENQUIRY_STATUSES = ["new", "read", "archived"] as const;
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number];

/** E- followed by ten hex digits, as the database derives it. */
export const REFERENCE = /^E-[0-9A-F]{10}$/;

export interface EnquirySummary {
  reference: string;
  createdAt: Date;
  status: EnquiryStatus;
  name: string;
  email: string;
  projectType: string;
  location: string | null;
  requestType: string;
  /** What the sender would prefer (IST); never a confirmed appointment. */
  preferredDate: string | null;
  preferredTime: string | null;
  notification: "pending" | "sent" | "failed" | null;
}

export interface EnquiryRecord extends EnquirySummary {
  timeline: string | null;
  budget: string | null;
  preferredContact: string;
  phone: string | null;
  services: string[];
  propertySize: string | null;
  message: string | null;
  consentedAt: Date;
  notificationAttempts: number | null;
  notificationError: string | null;
  notificationSentAt: Date | null;
}

const SELECT = `
  SELECT e.reference, e.created_at AS "createdAt", e.status::text AS status, e.name, e.email,
         e.project_type::text AS "projectType", e.location, e.timeline::text AS timeline,
         e.budget, e.preferred_contact::text AS "preferredContact", e.phone, e.message,
         e.request_type::text AS "requestType", e.services::text[] AS services,
         e.property_size::text AS "propertySize",
         to_char(e.preferred_date, 'YYYY-MM-DD') AS "preferredDate",
         to_char(e.preferred_time, 'HH24:MI') AS "preferredTime",
         e.consented_at AS "consentedAt",
         n.status::text AS notification, n.attempts AS "notificationAttempts",
         n.last_error AS "notificationError", n.sent_at AS "notificationSentAt"
    FROM enquiries e
    LEFT JOIN enquiry_notifications n ON n.enquiry_id = e.id AND n.kind = 'studio_new_enquiry'`;

export function normaliseReference(value: string): string | null {
  const reference = value.trim().toUpperCase();
  return REFERENCE.test(reference) ? reference : null;
}

/** Newest first. `status: null` lists every status. */
export async function listEnquiries(
  pool: pg.Pool,
  { status = "new", limit = 50 }: { status?: EnquiryStatus | null; limit?: number } = {},
): Promise<EnquirySummary[]> {
  const { rows } = await pool.query<EnquiryRecord>(
    `${SELECT}
     WHERE ($1::enquiry_status IS NULL OR e.status = $1::enquiry_status)
     ORDER BY e.created_at DESC
     LIMIT $2`,
    [status, Math.max(1, Math.min(limit, 1000))],
  );
  return rows.map(
    ({
      reference,
      createdAt,
      status: s,
      name,
      email,
      projectType,
      location,
      requestType,
      preferredDate,
      preferredTime,
      notification,
    }) => ({
      reference,
      createdAt,
      status: s,
      name,
      email,
      projectType,
      location,
      requestType,
      preferredDate,
      preferredTime,
      notification,
    }),
  );
}

/**
 * Every enquiry with this reference, oldest first. Almost always one: a
 * reference is ten random hex digits, and is not unique by design (see the
 * `reference` column), so a clash is shown rather than hidden.
 */
export async function findEnquiries(pool: pg.Pool, reference: string): Promise<EnquiryRecord[]> {
  const normalised = normaliseReference(reference);
  if (normalised === null) return [];
  const { rows } = await pool.query<EnquiryRecord>(
    `${SELECT} WHERE e.reference = $1 ORDER BY e.created_at`,
    [normalised],
  );
  return rows;
}

/**
 * Changes the workflow status of the one enquiry with this reference.
 * Changes nothing when no enquiry, or more than one, has it.
 */
export async function setEnquiryStatus(
  pool: pg.Pool,
  reference: string,
  status: EnquiryStatus,
): Promise<"changed" | "not_found" | "ambiguous"> {
  const normalised = normaliseReference(reference);
  if (normalised === null) return "not_found";
  const result = await pool.query(
    `UPDATE enquiries SET status = $2::enquiry_status
      WHERE reference = $1 AND (SELECT count(*) FROM enquiries WHERE reference = $1) = 1`,
    [normalised, status],
  );
  if ((result.rowCount ?? 0) === 1) return "changed";
  const { rows } = await pool.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM enquiries WHERE reference = $1",
    [normalised],
  );
  return (rows[0]?.n ?? 0) === 0 ? "not_found" : "ambiguous";
}

/** Every enquiry of the given status (or all), oldest first, for export. */
export async function exportEnquiries(
  pool: pg.Pool,
  { status = null }: { status?: EnquiryStatus | null } = {},
): Promise<EnquiryRecord[]> {
  const { rows } = await pool.query<EnquiryRecord>(
    `${SELECT}
     WHERE ($1::enquiry_status IS NULL OR e.status = $1::enquiry_status)
     ORDER BY e.created_at`,
    [status],
  );
  return rows;
}

export interface NotificationHealth {
  pending: number;
  failed: number;
  sent: number;
  /** How long the oldest pending notification has been waiting, in whole minutes; null when none is. */
  oldestPendingMinutes: number | null;
}

/** Counts only: no names, addresses or messages. For monitoring. */
export async function notificationHealth(pool: pg.Pool): Promise<NotificationHealth> {
  const { rows } = await pool.query<NotificationHealth>(
    `SELECT count(*) FILTER (WHERE status = 'pending')::int AS pending,
            count(*) FILTER (WHERE status = 'failed')::int AS failed,
            count(*) FILTER (WHERE status = 'sent')::int AS sent,
            floor(extract(epoch FROM now() - min(created_at) FILTER (WHERE status = 'pending')) / 60)::int
              AS "oldestPendingMinutes"
       FROM enquiry_notifications`,
  );
  return rows[0] ?? { pending: 0, failed: 0, sent: 0, oldestPendingMinutes: null };
}

const CSV_COLUMNS = [
  "reference",
  "createdAt",
  "status",
  "name",
  "email",
  "preferredContact",
  "phone",
  "requestType",
  "preferredDate",
  "preferredTime",
  "projectType",
  "location",
  "propertySize",
  "services",
  "timeline",
  "budget",
  "message",
] as const satisfies readonly (keyof EnquiryRecord)[];

/**
 * RFC 4180 CSV. A cell that a spreadsheet would read as a formula (starting
 * with = + - @, tab or carriage return) is prefixed with an apostrophe, so
 * opening the export cannot run anything a sender typed.
 */
export function toCsv(records: readonly EnquiryRecord[]): string {
  const cell = (value: string | number | Date | readonly string[] | null): string => {
    let text =
      value instanceof Date
        ? value.toISOString()
        : value === null
          ? ""
          : typeof value === "object"
            ? value.join("; ")
            : value.toString();
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return [
    CSV_COLUMNS.join(","),
    ...records.map((record) => CSV_COLUMNS.map((column) => cell(record[column])).join(",")),
  ]
    .join("\r\n")
    .concat("\r\n");
}
