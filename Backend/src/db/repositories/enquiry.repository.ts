import { sql } from "drizzle-orm";

import type { Orm } from "../database.ts";

/*
 * Project enquiries. The API's database role may insert and nothing else
 * (migrations 0010 and 0012), so this repository only inserts; it
 * deliberately does not use RETURNING, which would need read access to the
 * table. The studio's notification is queued by a trigger in the same
 * transaction (migration 0012).
 */

export interface NewEnquiry {
  submissionId: string;
  name: string;
  email: string;
  projectType: "residential" | "hospitality" | "workplace" | "retail" | "other";
  location: string;
  timeline:
    "undecided" | "within_3_months" | "3_to_6_months" | "6_to_12_months" | "over_12_months" | null;
  budget: string | null;
  preferredContact: "email" | "phone";
  phone: string | null;
  message: string;
}

export interface EnquiryRepository {
  /**
   * Stores one enquiry with the time consent was given (the database's clock).
   * Returns false, storing nothing, when an enquiry with the same submission
   * ID is already stored: the same form sent twice.
   */
  insert(enquiry: NewEnquiry): Promise<{ stored: boolean }>;
}

export function createEnquiryRepository(orm: Orm): EnquiryRepository {
  return {
    async insert(enquiry) {
      // ON CONFLICT DO NOTHING without a conflict target needs only INSERT (a
      // target would need SELECT on its column). It can mean only "this form
      // was already stored": submission_id is the table's one unique column
      // besides the generated primary key (the reference is deliberately not
      // unique), so no other enquiry can ever be dropped by it.
      const result = await orm.execute(sql`
        INSERT INTO enquiries (
          submission_id, name, email, project_type, location, timeline,
          budget, preferred_contact, phone, message, consented_at
        )
        VALUES (
          ${enquiry.submissionId}::uuid,
          ${enquiry.name},
          ${enquiry.email},
          ${enquiry.projectType}::enquiry_project_type,
          ${enquiry.location},
          ${enquiry.timeline}::enquiry_timeline,
          ${enquiry.budget},
          ${enquiry.preferredContact}::enquiry_contact_method,
          ${enquiry.phone},
          ${enquiry.message},
          now()
        )
        ON CONFLICT DO NOTHING`);
      return { stored: (result.rowCount ?? 0) === 1 };
    },
  };
}

/** The reference the database derives from a submission ID (see the `reference` column). */
export function referenceFor(submissionId: string): string {
  return `E-${submissionId.replaceAll("-", "").slice(0, 10).toUpperCase()}`;
}
