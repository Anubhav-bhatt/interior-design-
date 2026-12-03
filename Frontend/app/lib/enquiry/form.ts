/*
 * The contact page's form: its fields, the choices it offers and what makes an
 * answer usable. Used by the page (to help while somebody types) and by this
 * site's server (which never trusts that the page did). The API checks
 * everything again; the messages here are the API's own words.
 *
 * Nothing here knows when the studio is free. A preferred date is a wish, and
 * only the studio can turn a request into an appointment.
 */

/** What a person can be interested in. The last two ask to meet; the others name the work. */
export const INTERESTS = [
  { value: "residential", label: "Residential interior design", service: "residential_design" },
  { value: "commercial", label: "Commercial interior design", service: "commercial_design" },
  { value: "renovation", label: "Renovation", service: "renovation" },
  { value: "studio", label: "Studio consultation", service: null },
  { value: "visit", label: "Property / site visit", service: null },
] as const;

export type Interest = (typeof INTERESTS)[number]["value"];

export const PROPERTY_SIZES = [
  ["under_500", "Under 500 sq ft"],
  ["500_to_1000", "500 to 1,000 sq ft"],
  ["1000_to_2000", "1,000 to 2,000 sq ft"],
  ["2000_to_4000", "2,000 to 4,000 sq ft"],
  ["over_4000", "Over 4,000 sq ft"],
] as const;

export interface EnquiryFields {
  /** Chosen when the form was served; the same form sent twice is stored once. */
  submissionId: string;
  name: string;
  email: string;
  phone: string;
  interests: Interest[];
  location: string;
  message: string;
  budget: string;
  propertySize: string;
  preferredDate: string;
  consent: boolean;
  /** The hidden field people never see. */
  website: string;
}

export function interestsFrom(values: readonly unknown[]): Interest[] {
  return INTERESTS.map((interest) => interest.value).filter((value) => values.includes(value));
}

/** Reads the form. Unknown fields and choices are ignored; every value becomes a bounded string. */
export function readEnquiryForm(form: FormData): EnquiryFields {
  const text = (name: string, max: number): string => {
    const value = form.get(name);
    return typeof value === "string" ? value.slice(0, max) : "";
  };
  return {
    submissionId: text("submissionId", 64),
    name: text("name", 200),
    email: text("email", 300),
    phone: text("phone", 60),
    interests: interestsFrom(form.getAll("interests")),
    location: text("location", 200),
    message: text("message", 5000),
    budget: text("budget", 200),
    propertySize: text("propertySize", 40),
    preferredDate: text("preferredDate", 20),
    consent: form.get("consent") === "yes",
    website: text("website", 200),
  };
}

/** A preferred date may be from tomorrow to this many days ahead. */
export const MAX_DAYS_AHEAD = 365;

const DAY_MS = 24 * 60 * 60 * 1000;
/** India has one time zone and no daylight saving. */
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** Today in India, `days` from now, as YYYY-MM-DD. */
export function dateInIndia(days = 0, now: number = Date.now()): string {
  return new Date(now + IST_OFFSET_MS + days * DAY_MS).toISOString().slice(0, 10);
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PHONE = /^\+?[0-9][0-9 ()-]{5,22}[0-9]$/;

/** The first thing to fix in each field that needs it, in the order the page asks. */
export function checkEnquiry(fields: EnquiryFields): Partial<Record<keyof EnquiryFields, string>> {
  const problems: Partial<Record<keyof EnquiryFields, string>> = {};
  if (fields.name.trim() === "") problems.name = "Please enter your name.";
  if (!EMAIL.test(fields.email.trim()))
    problems.email = "Please enter an email address, like name@example.com.";
  const phone = fields.phone.trim();
  if (phone !== "" && !PHONE.test(phone))
    problems.phone = "Please enter a phone number using digits, like +91 98765 43210.";
  if (fields.interests.length === 0) {
    problems.interests = "Please choose at least one.";
  } else if (fields.interests.includes("studio") && fields.interests.includes("visit")) {
    problems.interests = "Please choose a studio consultation or a visit, whichever comes first.";
  }
  if (fields.location.trim() === "")
    problems.location = "Please say where the space is: a city or neighbourhood is enough.";
  const date = fields.preferredDate;
  if (date !== "") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date))
      problems.preferredDate = "Please choose a date from the calendar.";
    else if (date <= dateInIndia())
      problems.preferredDate = "Please choose a date from tomorrow onwards.";
    else if (date > dateInIndia(MAX_DAYS_AHEAD))
      problems.preferredDate = "Please choose a date within the next year.";
  }
  if (!fields.consent)
    problems.consent = "Please agree to the studio keeping these details so it can reply.";
  return problems;
}

/** The form in the API's terms: what was asked for, and the work it concerns. */
export function toApiEnquiry(fields: EnquiryFields) {
  const chosen = INTERESTS.filter((interest) => fields.interests.includes(interest.value));
  return {
    submissionId: fields.submissionId,
    name: fields.name,
    email: fields.email,
    phone: fields.phone,
    requestType: fields.interests.includes("visit")
      ? "site_visit"
      : fields.interests.includes("studio")
        ? "studio_appointment"
        : "design_consultation",
    services: chosen.flatMap((interest) => (interest.service === null ? [] : [interest.service])),
    // Only a home is certain from the choices offered.
    projectType:
      fields.interests.includes("residential") && !fields.interests.includes("commercial")
        ? "residential"
        : "other",
    location: fields.location,
    message: fields.message,
    budget: fields.budget,
    propertySize: fields.propertySize,
    preferredDate: fields.preferredDate,
    consent: fields.consent,
    ...(fields.website === "" ? {} : { website: fields.website }),
  };
}
