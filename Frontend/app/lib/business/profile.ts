/*
 * THE BUSINESS PROFILE: every fact the website states about the studio, in
 * one place, each with how far it can be relied on.
 *
 * - `confirmed`: supplied or approved by the studio. `source` says who and
 *   when (for example "Owner, email of 2 December 2026"). Shown publicly.
 * - `draft`: written so the site can be reviewed, not yet approved. Shown only
 *   where a page says so (the "Draft" note), or not at all; see each field.
 * - `missing`: not supplied. Never shown, never guessed. `needed` says what
 *   the studio must provide.
 *
 * To launch, the studio replaces drafts and missing facts with confirmed ones
 * here; no component needs to change. `npm run business:checklist` lists what
 * is still outstanding. The server validates this file when it starts
 * (`profile.server.ts`): a confirmed email must be an email address, a social
 * profile an https URL, and so on.
 *
 * Nothing here may be invented: no clients, awards, years of practice,
 * founders, team members, addresses or credentials that the studio has not
 * supplied.
 */

export type Fact<T> =
  | { status: "confirmed"; value: T; source: string }
  | { status: "draft"; value: T; note: string }
  | { status: "missing"; value: null; needed: string };

export interface Person {
  name: string;
  role: string;
  /** One or two sentences, in the studio's words. */
  biography: string;
}

export interface Address {
  lines: readonly string[];
  locality: string;
  region: string;
  postalCode: string;
  country: string;
}

export interface SocialProfile {
  platform: string;
  url: string;
}

export interface BusinessProfile {
  identity: {
    /** The full name, as used in titles, the footer and structured data. */
    name: Fact<string>;
    /** Shorter form, where space is tight. */
    shortName: Fact<string>;
    /** The text set as the wordmark in the header and footer. */
    wordmark: Fact<string>;
    /** What the studio does, in a few words, beside the name. */
    discipline: Fact<string>;
    /** One line about the studio: meta descriptions and the footer. */
    description: Fact<string>;
    /** The homepage headline. */
    tagline: Fact<string>;
    /** An image of the logo, when one exists (otherwise the wordmark is set in type). */
    logo: Fact<{ src: string; alt: string }>;
  };
  legal: {
    /** The registered name of the business that operates the website. */
    entityName: Fact<string>;
    /** Company or tax registration, where it must be published. */
    registration: Fact<string>;
    /** Where to write about personal data. */
    privacyContact: Fact<string>;
    /** How long enquiries are kept before deletion. */
    enquiryRetention: Fact<string>;
    /** The law and courts named in the terms of use. */
    jurisdiction: Fact<string>;
    /** Approval of the privacy notice, terms and cookie information. Until then they are drafts. */
    documentsApproved: Fact<string>;
    /** The email service that will send account and notification emails, once chosen. */
    emailProvider: Fact<string>;
    /** Where the website and its database are hosted, once decided. */
    hosting: Fact<string>;
  };
  contact: {
    email: Fact<string>;
    /** International format, e.g. +91 98765 43210. */
    phone: Fact<string>;
    address: Fact<Address>;
    /** Cities or regions the studio works in. */
    serviceAreas: Fact<readonly string[]>;
    social: Fact<readonly SocialProfile[]>;
    /** A promise about reply times, shown after an enquiry. Only if the studio makes it. */
    responseTime: Fact<string>;
  };
  people: {
    founders: Fact<readonly Person[]>;
    team: Fact<readonly Person[]>;
  };
  /**
   * The editorial content of the Expertise and Studio pages lives in
   * `lib/studio/content.server.ts`; this records whether it is approved.
   */
  editorial: {
    services: Fact<"see content.server.ts">;
    philosophy: Fact<"see content.server.ts">;
    process: Fact<"see content.server.ts">;
    introduction: Fact<"see content.server.ts">;
  };
}

const awaitingReview = "Written for review; awaiting the studio's approval.";

export const businessProfile: BusinessProfile = {
  identity: {
    name: {
      status: "draft",
      value: "Working Title Studio",
      note: "Placeholder name. The footer says so while it is in use.",
    },
    shortName: { status: "draft", value: "Working Title", note: "Placeholder name." },
    wordmark: { status: "draft", value: "Working Title", note: "Placeholder name." },
    discipline: {
      status: "confirmed",
      value: "Interior Architecture & Design",
      source: "Owner's brief for Phase 08: an interior architecture and design studio",
    },
    description: {
      status: "draft",
      value:
        "An interior architecture and design studio. Spaces planned around how they are lived in, and built from light, proportion and honest materials.",
      note: awaitingReview,
    },
    tagline: { status: "draft", value: "Spaces shaped around life.", note: awaitingReview },
    logo: {
      status: "missing",
      value: null,
      needed:
        "The studio's logo (SVG preferred), if it has one; until then the name is set in type.",
    },
  },
  legal: {
    entityName: {
      status: "missing",
      value: null,
      needed: "The registered name of the business that operates the website.",
    },
    registration: {
      status: "missing",
      value: null,
      needed: "Company or tax registration details, if they must be published.",
    },
    privacyContact: {
      status: "missing",
      value: null,
      needed: "An email or postal address for questions and requests about personal data.",
    },
    enquiryRetention: {
      status: "missing",
      value: null,
      needed: "How long enquiries are kept (for example, 24 months after the last contact).",
    },
    jurisdiction: {
      status: "missing",
      value: null,
      needed: "The governing law and courts for the terms of use.",
    },
    documentsApproved: {
      status: "missing",
      value: null,
      needed:
        "Review and approval of /privacy, /terms and /cookies by the studio and its legal adviser.",
    },
    emailProvider: {
      status: "missing",
      value: null,
      needed: "The email service chosen to send account and enquiry-notification emails.",
    },
    hosting: {
      status: "missing",
      value: null,
      needed: "The hosting provider and region for the website and its database.",
    },
  },
  contact: {
    email: { status: "missing", value: null, needed: "The studio's public email address." },
    phone: { status: "missing", value: null, needed: "A public phone number, if any." },
    address: {
      status: "missing",
      value: null,
      needed: "The studio's address, if it should be published.",
    },
    serviceAreas: {
      status: "missing",
      value: null,
      needed: "The cities or regions the studio takes projects in.",
    },
    social: {
      status: "missing",
      value: null,
      needed: "Links to the studio's real social profiles (https), if any.",
    },
    responseTime: {
      status: "missing",
      value: null,
      needed: "Whether the studio promises a reply time to new enquiries, and what it is.",
    },
  },
  people: {
    founders: {
      status: "missing",
      value: null,
      needed: "Founders' names, roles and short biographies, with permission to publish.",
    },
    team: {
      status: "missing",
      value: null,
      needed: "Team members to introduce, if any, with permission to publish.",
    },
  },
  editorial: {
    services: { status: "draft", value: "see content.server.ts", note: awaitingReview },
    philosophy: { status: "draft", value: "see content.server.ts", note: awaitingReview },
    process: { status: "draft", value: "see content.server.ts", note: awaitingReview },
    introduction: { status: "draft", value: "see content.server.ts", note: awaitingReview },
  },
};

/** The value when the studio has confirmed it; otherwise null. For anything shown as fact. */
export function confirmed<T>(fact: Fact<T>): T | null {
  return fact.status === "confirmed" ? fact.value : null;
}

/** The value when confirmed or drafted for review; null when missing. For placeholders shown as such. */
export function usable<T>(fact: Fact<T>): T | null {
  return fact.status === "missing" ? null : fact.value;
}

export interface OutstandingItem {
  /** Dotted path in the profile, e.g. `contact.email`. */
  field: string;
  status: "draft" | "missing";
  /** What is needed, or why the draft is a draft. */
  detail: string;
}

/** Everything the studio still has to supply or approve, in the profile's order. */
export function outstandingItems(profile: BusinessProfile = businessProfile): OutstandingItem[] {
  const items: OutstandingItem[] = [];
  for (const [group, facts] of Object.entries(profile)) {
    for (const [name, fact] of Object.entries(facts as Record<string, Fact<unknown>>)) {
      if (fact.status === "draft") {
        items.push({ field: `${group}.${name}`, status: "draft", detail: fact.note });
      } else if (fact.status === "missing") {
        items.push({ field: `${group}.${name}`, status: "missing", detail: fact.needed });
      }
    }
  }
  return items;
}
