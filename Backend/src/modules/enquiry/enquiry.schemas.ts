import { z } from "zod";

/*
 * What the contact form may send. Strict: an unknown field is a 400, so a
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

/** Links in the message beyond this many are refused: the commonest mark of spam. */
export const MAX_LINKS = 3;
const LINK = /(https?:\/\/|www\.)\S+/gi;

/** Digits, spaces, brackets and hyphens, optionally starting with +: 7 to 24 characters. */
const PHONE = /^\+?[0-9][0-9 ()-]{5,22}[0-9]$/;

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
    message: z
      .string()
      .transform((value) =>
        value
          .replaceAll("\r\n", "\n")
          .replaceAll(/[ \t]+$/gm, "")
          .trim(),
      )
      .pipe(
        z
          .string()
          .min(20, "Please tell us a little more: at least 20 characters.")
          .max(4000, "Please keep your message under 4,000 characters.")
          .refine(
            (value) => (value.match(LINK) ?? []).length <= MAX_LINKS,
            `Please include no more than ${MAX_LINKS} links.`,
          ),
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
  .superRefine((input, ctx) => {
    if (input.preferredContact === "phone" && input.phone === null) {
      ctx.addIssue({
        code: "custom",
        path: ["phone"],
        message: "Please add a phone number, or choose email.",
      });
    }
  });

export type EnquiryInput = z.infer<typeof enquirySchema>;
