import { referenceFor, type EnquiryRepository } from "../../db/repositories/enquiry.repository.ts";
import type { ThrottleRule } from "../../db/repositories/identity.repository.ts";
import { RateLimitedError, ValidationError } from "../../lib/errors.ts";
import { sha256Hex } from "../identity/secrets.ts";
import type { EnquiryInput } from "./enquiry.schemas.ts";

/*
 * Receiving a project enquiry or a consultation request: refuse automated submissions, limit how often
 * one address (and, behind a trusted proxy, one client) may write, then store
 * the enquiry. Success means it is stored. The same form sent twice (same
 * submission ID) is stored once, and both replies give the same reference.
 *
 * Nothing here sends email. The database queues the studio's notification in
 * the same transaction as the enquiry (migration 0012), and a separate
 * operator process delivers it (`npm run enquiries:notify`), so a slow or
 * unavailable email provider can neither delay nor lose an enquiry.
 */

const HOUR = 60 * 60 * 1000;

export const ENQUIRY_THROTTLES = {
  /** Three enquiries an hour from one email address. */
  perAddress: { limit: 3, windowMs: HOUR, blockMs: HOUR },
  /** Ten an hour from one client, counted only when a trusted proxy names it. */
  perClient: { limit: 10, windowMs: HOUR, blockMs: HOUR },
} as const satisfies Record<string, ThrottleRule>;

/** The attempt counters shared with customer identity, kept in PostgreSQL. */
export interface Throttles {
  throttleBlockedUntil(key: string): Promise<Date | null>;
  throttleHit(key: string, rule: ThrottleRule): Promise<Date | null>;
}

export interface EnquiryReceipt {
  /** The reference shown to the sender, e.g. E-3F9A21C0B4. */
  reference: string;
  /** False when this exact form had already been stored (a repeated submission). */
  stored: boolean;
}

export interface EnquiryService {
  submit(input: EnquiryInput, client: { clientAddress: string | null }): Promise<EnquiryReceipt>;
}

/** Hashed so a counter never holds an email or network address. */
const keyFor = (kind: "address" | "client", value: string): string =>
  `enquiry:${kind}:${sha256Hex(`enquiry:${value}`).slice(0, 32)}`;

export function createEnquiryService(
  repository: EnquiryRepository,
  throttles: Throttles,
): EnquiryService {
  return {
    async submit(input, { clientAddress }) {
      if (input.website !== undefined && input.website.trim() !== "") {
        // People never see this field. Say no more than that it was not accepted.
        throw new ValidationError([{ path: "form", message: "This enquiry could not be sent." }]);
      }

      const keys: [string, ThrottleRule][] = [
        [keyFor("address", input.email.toLowerCase()), ENQUIRY_THROTTLES.perAddress],
        ...(clientAddress === null
          ? []
          : [
              [keyFor("client", clientAddress), ENQUIRY_THROTTLES.perClient] as [
                string,
                ThrottleRule,
              ],
            ]),
      ];
      for (const [key] of keys) {
        const until = await throttles.throttleBlockedUntil(key);
        if (until !== null) throw new RateLimitedError((until.getTime() - Date.now()) / 1000);
      }

      const { stored } = await repository.insert({
        submissionId: input.submissionId,
        name: input.name,
        email: input.email,
        projectType: input.projectType,
        location: input.location,
        timeline: input.timeline,
        budget: input.budget,
        preferredContact: input.preferredContact,
        // A number is kept only when the sender gave one.
        phone: input.phone,
        message: input.message,
        requestType: input.requestType,
        services: input.services,
        propertySize: input.propertySize,
        preferredDate: input.preferredDate,
        preferredTime: input.preferredTime,
      });

      // Counted only when something was stored, so neither a failed attempt
      // nor a repeated submission uses up the allowance.
      if (stored) for (const [key, rule] of keys) await throttles.throttleHit(key, rule);
      return { reference: referenceFor(input.submissionId), stored };
    },
  };
}
