import { z } from "zod";

/*
 * What the contact and consultation forms may send. One schema, because both
 * are the same thing to the studio: somebody who wrote. A consultation request
 * may add what it is for, the size of the property and when the sender would
 * like to meet, and may leave the description out. Strict: an unknown field is a 400, so a
 * client cannot set a status, a date or an ID. Messages are written for the
 * person filling in the form; the storefront shows them beside each field.
 */

/** Trimmed text; an empty string counts as not given. */
const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .default(null);

/** Collapses runs of spaces and removes control characters other than line breaks. */
const clean = (value: string): string =>
  value
    // eslint-disable-next-line no-control-regex -- removing control characters is the point
    .replaceAll(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replaceAll(/[ \t]+/g, " ")
    .trim();

/** The least a project enquiry may say. */
export const MIN_ENQUIRY_MESSAGE = 20;

/** Links in the message beyond this many are refused: the commonest mark of spam. */
export const MAX_LINKS = 3;
const LINK = /(https?:\/\/|www\.)\S+/gi;

/** Digits, spaces, brackets and hyphens, optionally starting with +: 7 to 24 characters. */
const PHONE = /^\+?[0-9][0-9 ()-]{5,22}[0-9]$/;

export const REQUEST_TYPES = [
  "project_enquiry",
  "design_consultation",
  "site_visit",
  "studio_appointment",
  "online_consultation",
] as const;

export const SERVICES = [
  "residential_design",
  "commercial_design",
  "renovation",
  "interior_architecture",
  "space_planning",
  "furniture_lighting_styling",
] as const;

export const PROPERTY_SIZES = [
  "under_500",
  "500_to_1000",
  "1000_to_2000",
  "2000_to_4000",
  "over_4000",
  "not_sure",
] as const;

/** A preferred date may be from tomorrow to this many days ahead. */
export const MAX_DAYS_AHEAD = 365;

const DAY_MS = 24 * 60 * 60 * 1000;
/** India has one time zone and no daylight saving. */
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** Today in India, as YYYY-MM-DD, `days` from now. */
export function dateInIndia(days = 0, now: number = Date.now()): string {
  return new Date(now + IST_OFFSET_MS + days * DAY_MS).toISOString().slice(0, 10);
}

/** An optional field: absent, null and "" all mean not given. */
const blankAsNull = (value: unknown): unknown => (value === "" ? null : value);

export const enquirySchema = z
  .strictObject({
    /**
     * Chosen when the form was served (a random UUID), so a second submission
     * of the same form is recognised and not stored twice.
     */
    submissionId: z.uuid({
      version: "v4",
      error: "Please reload the page and send the form again.",
    }),
    name: z
      .string()
      .transform(clean)
      .pipe(
        z
          .string()
          .min(1, "Please enter your name.")
          .max(120, "Please keep your name under 120 characters."),
      ),
    email: z
      .string()
      .trim()
      .max(254, "Please check your email address.")
      .pipe(z.email("Please enter an email address, like name@example.com.")),
    projectType: z.enum(["residential", "hospitality", "workplace", "retail", "other"], {
      error: "Please choose the kind of space.",
    }),
    location: z
      .string()
      .transform(clean)
      .pipe(
        z
          .string()
          .min(1, "Please say where the space is: a city or neighbourhood is enough.")
          .max(120, "Please keep the location under 120 characters."),
      ),
    timeline: z
      .enum(["undecided", "within_3_months", "3_to_6_months", "6_to_12_months", "over_12_months"], {
        error: "Please choose one of the timings offered.",
      })
      .nullable()
      .default(null),
    budget: optionalText(80, "Please keep the budget under 80 characters."),
    preferredContact: z
      .enum(["email", "phone"], { error: "Please choose email or phone." })
      .default("email"),
    phone: optionalText(24, "Please check the phone number.").pipe(
      z
        .string()
        .regex(PHONE, "Please enter a phone number using digits, like +91 98765 43210.")
        .nullable(),
    ),
    requestType: z
      .enum(REQUEST_TYPES, { error: "Please choose what you would like to arrange." })
      .default("project_enquiry"),
    services: z
      .array(z.enum(SERVICES, { error: "Please choose from the services listed." }))
      .max(SERVICES.length, "Please choose from the services listed.")
      .default([])
      .transform((values) => SERVICES.filter((service) => values.includes(service))),
    propertySize: z
      .preprocess(
        blankAsNull,
        z.enum(PROPERTY_SIZES, { error: "Please choose one of the sizes offered." }).nullable(),
      )
      .default(null),
    preferredDate: z
      .preprocess(
        blankAsNull,
        z.iso.date({ error: "Please choose a date from the calendar." }).nullable(),
      )
      .default(null),
    preferredTime: z
      .preprocess(
        blankAsNull,
        z
          .string()
          .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Please enter a time like 10:30, or leave it empty.")
          .nullable(),
      )
      .default(null),
    /** Required for a project enquiry (below); optional when asking for a consultation. */
    message: z
      .string()
      .nullable()
      .default(null)
      .transform((value) => {
        const text = (value ?? "")
          .replaceAll("\r\n", "\n")
          .replaceAll(/[ \t]+$/gm, "")
          .trim();
        return text === "" ? null : text;
      })
      .pipe(
        z
          .string()
          .max(4000, "Please keep your message under 4,000 characters.")
          .refine(
            (value) => (value.match(LINK) ?? []).length <= MAX_LINKS,
            `Please include no more than ${MAX_LINKS} links.`,
          )
          .nullable(),
      ),
    consent: z.literal(true, {
      error: "Please agree to the studio keeping these details so it can reply.",
    }),
    /**
     * A field people never see (the storefront hides it from view and from
     * assistive technology). Automated form fillers complete it; people do not.
     */
    website: z.string().max(200).optional(),
  })
  .superRefine(
    (input, ctx) => {
      // Runs even when a field above is invalid (see `when`), so that the person is told about
      // every problem at once. A field that failed may hold anything: nothing is assumed of it.
      const given = input as { [Key in keyof typeof input]?: unknown };
      const issue = (path: string, message: string): void => {
        ctx.addIssue({ code: "custom", path: [path], message });
      };
      const missing = (value: unknown): boolean => value === null || value === undefined;

      if (given.preferredContact === "phone" && missing(given.phone)) {
        issue("phone", "Please add a phone number, or choose email.");
      }
      if (given.requestType === "project_enquiry") {
        if (typeof given.message !== "string" || given.message.length < MIN_ENQUIRY_MESSAGE) {
          issue("message", "Please tell us a little more: at least 20 characters.");
        }
        // A plain enquiry has no appointment; these belong to a consultation request only.
        for (const field of ["propertySize", "preferredDate", "preferredTime"] as const) {
          if (!missing(given[field])) issue(field, "This belongs to a consultation request.");
        }
        if (Array.isArray(given.services) && given.services.length > 0) {
          issue("services", "This belongs to a consultation request.");
        }
        return;
      }
      if (!(REQUEST_TYPES as readonly unknown[]).includes(given.requestType)) return;
      // Services, size, date and description are all optional here. A date, when given, must be usable.
      const date = given.preferredDate;
      if (missing(date)) {
        if (!missing(given.preferredTime)) {
          issue("preferredDate", "Please choose a date to go with the time.");
        }
      } else if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
        if (date <= dateInIndia()) {
          issue("preferredDate", "Please choose a date from tomorrow onwards.");
        } else if (date > dateInIndia(MAX_DAYS_AHEAD)) {
          issue("preferredDate", "Please choose a date within the next year.");
        }
      }
    },
    { when: ({ value }) => typeof value === "object" && value !== null },
  );

export type EnquiryInput = z.infer<typeof enquirySchema>;
