import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  time,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import { id, timestamps, timestamptz } from "./columns.ts";

/*
 * Project enquiries sent from the studio's contact page (Phase 08, extended in
 * Phase 09), and consultation requests from the same page (Phase 11A).
 * Both are rows here: one table, one outbox, one operator command. A preferred
 * date is the sender's wish, never a booking: nothing in this system confirms
 * an appointment.
 *
 * The API may only INSERT here (migrations 0010 and 0012): it cannot read,
 * change or delete an enquiry, so a compromised API process cannot list the
 * people who wrote to the studio. Enquiries are read by the studio with the
 * operator command (`npm run enquiries`, migration role), never through the
 * public API.
 *
 * Nothing about the sender's device or network is stored: no IP address, no
 * user agent. Rate limits use hashed keys in `auth_throttles`.
 */

export const enquiryProjectType = pgEnum("enquiry_project_type", [
  "residential",
  "hospitality",
  "workplace",
  "retail",
  "other",
]);

export const enquiryTimeline = pgEnum("enquiry_timeline", [
  "undecided",
  "within_3_months",
  "3_to_6_months",
  "6_to_12_months",
  "over_12_months",
]);

/** How the sender would like the studio to reply (Phase 09). */
export const enquiryContactMethod = pgEnum("enquiry_contact_method", ["email", "phone"]);

/** What the sender asked for: a plain enquiry, or one of the ways to meet the studio (Phase 11A). */
export const enquiryRequestType = pgEnum("enquiry_request_type", [
  "project_enquiry",
  "design_consultation",
  "site_visit",
  "studio_appointment",
  "online_consultation",
]);

/** The help a consultation is about; one request may name several. */
export const enquiryService = pgEnum("enquiry_service", [
  "residential_design",
  "commercial_design",
  "renovation",
  "interior_architecture",
  "space_planning",
  "furniture_lighting_styling",
]);

/** Roughly how large the property is, in square feet. */
export const enquiryPropertySize = pgEnum("enquiry_property_size", [
  "under_500",
  "500_to_1000",
  "1000_to_2000",
  "2000_to_4000",
  "over_4000",
  "not_sure",
]);

/** Workflow for whoever reads the enquiries; the API always writes `new`. */
export const enquiryStatus = pgEnum("enquiry_status", ["new", "read", "archived"]);

export const enquiries = pgTable(
  "enquiries",
  {
    id: id(),
    /**
     * Chosen once per form, when the page is served, and sent with the
     * enquiry. A second submission of the same form (a double click, a
     * resubmitted page, a retry) has the same value and is not stored twice.
     * Rows from before Phase 09 were given a random value by the migration.
     */
    submissionId: uuid("submission_id")
      .notNull()
      .default(sql`gen_random_uuid()`),
    /**
     * The short reference shown to the sender and used by the studio, derived
     * from the (random, version 4) submission ID: `E-` and ten hex digits.
     * Indexed but deliberately not unique: the submission ID must be the only
     * unique column, so the API's insert-only "ON CONFLICT DO NOTHING" can
     * mean nothing but "this form was already stored" (a unique reference
     * would let a one-in-a-trillion clash drop an enquiry silently). The
     * operator command shows every match for a reference.
     */
    reference: text("reference")
      .notNull()
      .generatedAlwaysAs(sql`'E-' || upper(substr(replace(submission_id::text, '-', ''), 1, 10))`),
    name: text("name").notNull(),
    email: text("email").notNull(),
    projectType: enquiryProjectType("project_type").notNull(),
    location: text("location"),
    timeline: enquiryTimeline("timeline"),
    /** Free text in the sender's own words and currency ("around 40 lakh"); optional. */
    budget: text("budget"),
    preferredContact: enquiryContactMethod("preferred_contact").notNull().default("email"),
    /** Only when given; required by the API when the preferred contact is a phone call. */
    phone: text("phone"),
    /** What was asked for. Rows from before Phase 11A are project enquiries. */
    requestType: enquiryRequestType("request_type").notNull().default("project_enquiry"),
    /** The help asked for; empty for a project enquiry. */
    services: enquiryService("services")
      .array()
      .notNull()
      .default(sql`'{}'::enquiry_service[]`),
    propertySize: enquiryPropertySize("property_size"),
    /** When the sender would like to meet, in Indian Standard Time: a wish, not a booking. */
    preferredDate: date("preferred_date", { mode: "string" }),
    /** Null when any time that day suits. */
    preferredTime: time("preferred_time", { precision: 0 }),
    /** Required for a project enquiry; optional when asking for a consultation. */
    message: text("message"),
    /** When the sender agreed to the studio storing these details to reply. */
    consentedAt: timestamptz("consented_at").notNull(),
    status: enquiryStatus("status").notNull().default("new"),
    ...timestamps(),
  },
  (t) => [
    unique("enquiries_submission_id_unique").on(t.submissionId),
    index("enquiries_reference_idx").on(t.reference),
    check("enquiries_name_length", sql`char_length(${t.name}) BETWEEN 1 AND 120`),
    check(
      "enquiries_email_format",
      sql`char_length(${t.email}) BETWEEN 3 AND 254 AND ${t.email} ~ '^[^@[:space:]]+@[^@[:space:]]+$'`,
    ),
    check(
      "enquiries_location_length",
      sql`${t.location} IS NULL OR char_length(${t.location}) BETWEEN 1 AND 120`,
    ),
    check(
      "enquiries_budget_length",
      sql`${t.budget} IS NULL OR char_length(${t.budget}) BETWEEN 1 AND 80`,
    ),
    check(
      "enquiries_phone_format",
      sql`${t.phone} IS NULL OR ${t.phone} ~ '^\\+?[0-9][0-9 ()-]{5,22}[0-9]$'`,
    ),
    check(
      "enquiries_phone_when_preferred",
      sql`${t.preferredContact} <> 'phone' OR ${t.phone} IS NOT NULL`,
    ),
    check(
      "enquiries_message_length",
      sql`${t.message} IS NULL OR char_length(${t.message}) BETWEEN 1 AND 4000`,
    ),
    // coalesce, because a check that evaluates to NULL passes.
    check(
      "enquiries_message_when_enquiry",
      sql`${t.requestType} <> 'project_enquiry' OR coalesce(char_length(${t.message}), 0) >= 20`,
    ),
    check("enquiries_services_count", sql`cardinality(${t.services}) <= 6`),
    check(
      "enquiries_time_needs_date",
      sql`${t.preferredTime} IS NULL OR ${t.preferredDate} IS NOT NULL`,
    ),
    index("enquiries_status_created_idx").on(t.status, t.createdAt),
  ],
);

/*
 * The notification outbox (Phase 09). A row is written by a trigger in the
 * same transaction as the enquiry (migration 0012), so an enquiry can never
 * be stored without its notification, and a notification can never be lost
 * because an email provider was unavailable when the enquiry arrived.
 *
 * `npm run enquiries:notify` (the migration role) sends pending rows and
 * records the outcome. The API's runtime role has no privileges here at all.
 * Rows hold no enquiry content, only a reference to it.
 */

export const notificationKind = pgEnum("enquiry_notification_kind", ["studio_new_enquiry"]);

export const notificationStatus = pgEnum("enquiry_notification_status", [
  "pending",
  "sent",
  "failed",
]);

export const enquiryNotifications = pgTable(
  "enquiry_notifications",
  {
    id: id(),
    enquiryId: uuid("enquiry_id")
      .notNull()
      .references(() => enquiries.id, { onDelete: "cascade" }),
    kind: notificationKind("kind").notNull(),
    status: notificationStatus("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    /** Not before this time: set after a failed attempt (backing off). */
    nextAttemptAt: timestamptz("next_attempt_at").notNull().defaultNow(),
    /** A short error class from the last failed attempt; never message content. */
    lastError: text("last_error"),
    sentAt: timestamptz("sent_at"),
    ...timestamps(),
  },
  (t) => [
    unique("enquiry_notifications_enquiry_kind_unique").on(t.enquiryId, t.kind),
    check("enquiry_notifications_attempts_range", sql`${t.attempts} BETWEEN 0 AND 100`),
    check(
      "enquiry_notifications_sent_complete",
      sql`(${t.status} = 'sent') = (${t.sentAt} IS NOT NULL)`,
    ),
    check(
      "enquiry_notifications_last_error_length",
      sql`${t.lastError} IS NULL OR char_length(${t.lastError}) <= 200`,
    ),
    index("enquiry_notifications_due_idx").on(t.status, t.nextAttemptAt),
  ],
);
