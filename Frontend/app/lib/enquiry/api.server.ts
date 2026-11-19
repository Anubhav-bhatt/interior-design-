import { randomUUID } from "node:crypto";

import { getServerConfig } from "../config.server";

/*
 * The contact page's side of project enquiries. The browser posts the form to
 * this server; this server sends it to the API as JSON with the browser's
 * checked Origin. Nothing in the enquiry is logged here: failures are
 * reported by kind, never with the request body.
 */

export interface EnquiryFields {
  /** Chosen when the form was served; the same form sent twice is stored once. */
  submissionId: string;
  name: string;
  email: string;
  projectType: string;
  location: string;
  timeline: string;
  budget: string;
  preferredContact: string;
  phone: string;
  message: string;
  consent: boolean;
  /** The hidden field people never see. */
  website: string;
}

export type EnquiryOutcome =
  | { kind: "received"; reference: string | null }
  | { kind: "invalid"; errors: Record<string, string> }
  | { kind: "limited"; retryAfterSeconds: number | null }
  | { kind: "unavailable" };

/** Reads the posted form. Unknown fields are ignored; every value becomes a bounded string. */
export function readEnquiryForm(form: FormData): EnquiryFields {
  const text = (name: string, max: number): string => {
    const value = form.get(name);
    return typeof value === "string" ? value.slice(0, max) : "";
  };
  return {
    submissionId: text("submissionId", 64),
    name: text("name", 200),
    email: text("email", 300),
    projectType: text("projectType", 40),
    location: text("location", 200),
    timeline: text("timeline", 40),
    budget: text("budget", 200),
    preferredContact: text("preferredContact", 20),
    phone: text("phone", 60),
    message: text("message", 5000),
    consent: form.get("consent") === "yes",
    website: text("website", 200),
  };
}

export async function submitEnquiry(
  request: Request,
  fields: EnquiryFields,
): Promise<EnquiryOutcome> {
  const { catalogApiUrl, catalogApiTimeoutMs } = getServerConfig();
  const incomingId = request.headers.get("x-request-id");
  const headers: Record<string, string> = {
    accept: "application/json",
    "content-type": "application/json",
    "x-request-id":
      incomingId !== null && /^[A-Za-z0-9_-]{8,64}$/.test(incomingId) ? incomingId : randomUUID(),
  };
  const origin = request.headers.get("origin");
  if (origin !== null) headers.origin = origin;

  let response: Response;
  try {
    response = await fetch(new URL("/api/v1/enquiries", catalogApiUrl), {
      method: "POST",
      headers,
      body: JSON.stringify({
        submissionId: fields.submissionId,
        name: fields.name,
        email: fields.email,
        projectType: fields.projectType,
        location: fields.location,
        timeline: fields.timeline === "" ? null : fields.timeline,
        budget: fields.budget,
        preferredContact: fields.preferredContact === "phone" ? "phone" : "email",
        phone: fields.phone,
        message: fields.message,
        consent: fields.consent,
        ...(fields.website === "" ? {} : { website: fields.website }),
      }),
      redirect: "error",
      signal: AbortSignal.timeout(catalogApiTimeoutMs),
    });
  } catch {
    console.error("Enquiry could not be sent: the API did not answer");
    return { kind: "unavailable" };
  }

  // 201: stored now. 200: this same form was stored already (sent twice); nothing new was stored.
  if (response.status === 201 || response.status === 200) {
    const body = (await response.json().catch(() => null)) as {
      data?: { reference?: unknown };
    } | null;
    const reference = body?.data?.reference;
    return {
      kind: "received",
      reference:
        typeof reference === "string" && /^E-[0-9A-F]{10}$/.test(reference) ? reference : null,
    };
  }
  if (response.status === 429) {
    const after = Number(response.headers.get("retry-after"));
    return {
      kind: "limited",
      retryAfterSeconds: Number.isFinite(after) && after > 0 ? after : null,
    };
  }
  if (response.status === 400) {
    const body = (await response.json().catch(() => null)) as {
      error?: { details?: { path?: unknown; message?: unknown }[] };
    } | null;
    const errors: Record<string, string> = {};
    for (const detail of body?.error?.details ?? []) {
      if (typeof detail.path === "string" && typeof detail.message === "string") {
        errors[detail.path] ??= detail.message;
      }
    }
    return {
      kind: "invalid",
      errors:
        Object.keys(errors).length === 0
          ? { form: "Please check the form and try again." }
          : errors,
    };
  }
  console.error(`Enquiry could not be sent: the API answered ${response.status}`);
  return { kind: "unavailable" };
}
