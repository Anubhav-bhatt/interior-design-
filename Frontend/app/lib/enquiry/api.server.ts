import { randomUUID } from "node:crypto";

import { getServerConfig } from "../config.server";
import { toApiEnquiry, type EnquiryFields } from "./form";

/*
 * The contact page's side of enquiries and consultation requests. The browser posts the form to
 * this server; this server sends it to the API as JSON with the browser's
 * checked Origin. Nothing in the enquiry is logged here: failures are
 * reported by kind, never with the request body.
 */

export type EnquiryOutcome =
  | { kind: "received"; reference: string | null }
  | { kind: "invalid"; errors: Record<string, string> }
  | { kind: "limited"; retryAfterSeconds: number | null }
  | { kind: "unavailable" };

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
      body: JSON.stringify(toApiEnquiry(fields)),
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
        // The API's "services.0" is about the interests chosen here.
        const field = detail.path.split(".")[0] ?? "form";
        errors[field === "services" || field === "requestType" ? "interests" : field] ??=
          detail.message;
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
