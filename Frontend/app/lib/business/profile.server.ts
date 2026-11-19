import { z } from "zod";

import { businessProfile, type BusinessProfile } from "./profile";

/*
 * Validates the business profile once, when the server first uses it: a
 * confirmed fact must say where it came from and be well formed (an email
 * address, an https profile URL, an international phone number); a missing
 * fact must carry no value. Invalid content stops the page from rendering
 * rather than publishing a wrong fact. The test suite runs the same check.
 */

const text = (max: number) => z.string().trim().min(1).max(max);

const fact = <T extends z.ZodType>(value: T) =>
  z.discriminatedUnion("status", [
    z.strictObject({ status: z.literal("confirmed"), value, source: text(200) }),
    z.strictObject({ status: z.literal("draft"), value, note: text(200) }),
    z.strictObject({ status: z.literal("missing"), value: z.null(), needed: text(200) }),
  ]);

const person = z.strictObject({ name: text(80), role: text(80), biography: text(400) });
const editorial = fact(z.literal("see content.server.ts"));

export const businessProfileSchema = z.strictObject({
  identity: z.strictObject({
    name: fact(text(80)),
    shortName: fact(text(40)),
    wordmark: fact(text(40)),
    discipline: fact(text(60)),
    description: fact(text(200)),
    tagline: fact(text(60)),
    logo: fact(
      z.strictObject({ src: z.string().regex(/^\/[^\s]+\.(svg|png|webp)$/), alt: text(120) }),
    ),
  }),
  legal: z.strictObject({
    entityName: fact(text(160)),
    registration: fact(text(160)),
    privacyContact: fact(text(254)),
    enquiryRetention: fact(text(200)),
    jurisdiction: fact(text(200)),
    documentsApproved: fact(text(200)),
    emailProvider: fact(text(120)),
    hosting: fact(text(160)),
  }),
  contact: z.strictObject({
    email: fact(z.email().max(254)),
    phone: fact(
      z.string().regex(/^\+[1-9][0-9 ]{6,20}[0-9]$/, "international format, e.g. +91 98765 43210"),
    ),
    address: fact(
      z.strictObject({
        lines: z.array(text(120)).min(1).max(4),
        locality: text(80),
        region: text(80),
        postalCode: text(20),
        country: text(80),
      }),
    ),
    serviceAreas: fact(z.array(text(80)).min(1).max(20)),
    social: fact(
      z
        .array(z.strictObject({ platform: text(40), url: z.url({ protocol: /^https$/ }) }))
        .min(1)
        .max(8),
    ),
    responseTime: fact(text(120)),
  }),
  people: z.strictObject({
    founders: fact(z.array(person).min(1).max(6)),
    team: fact(z.array(person).min(1).max(40)),
  }),
  editorial: z.strictObject({
    services: editorial,
    philosophy: editorial,
    process: editorial,
    introduction: editorial,
  }),
});

let checked = false;

/** Throws, naming the field, when the profile is not valid. Runs once per server. */
export function assertBusinessProfile(profile: BusinessProfile = businessProfile): void {
  if (checked && profile === businessProfile) return;
  const result = businessProfileSchema.safeParse(profile);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`The business profile is not valid:\n${problems}`);
  }
  if (profile === businessProfile) checked = true;
}
