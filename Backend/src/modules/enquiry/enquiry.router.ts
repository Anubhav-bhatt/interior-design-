import { Router } from "express";

import { parseRequest } from "../catalog/catalog.schemas.ts";
import { noStore, requireTrustedOrigin } from "../identity/identity.router.ts";
import { enquirySchema } from "./enquiry.schemas.ts";
import type { EnquiryService } from "./enquiry.service.ts";

/*
 * POST /enquiries   { submissionId, name, email, projectType, location, timeline?, budget?,
 *                     preferredContact?, phone?, message, consent, website? }
 *
 * A consultation request (Phase 11A) also sends { requestType, services?, propertySize?,
 * preferredDate?, preferredTime? } and may leave the message out. Its answer is the
 * same: the request is received. Nothing here can confirm an appointment.
 *
 * 201 { received: true, reference } when the enquiry is stored, and 200 with
 * the same body when this submission ID was already stored (the same form sent
 * again: nothing is stored twice). 400 with field details when it is not
 * valid; 429 with Retry-After when an address or client has written too often;
 * 403 or 415 for cross-site or non-JSON requests (the same checks as accounts);
 * 503 when the database is unavailable. Nothing else about the enquiry is
 * returned, and nothing in it is logged.
 */

export interface EnquiryHttpOptions {
  allowedOrigins: readonly string[];
  /** True when Express's `trust proxy` is configured, so `req.ip` is the real client. */
  trustsProxy: boolean;
}

export function createEnquiryRouter(
  service: EnquiryService,
  { allowedOrigins, trustsProxy }: EnquiryHttpOptions,
): Router {
  const router = Router();
  router.use("/enquiries", noStore, requireTrustedOrigin(allowedOrigins));

  router.post("/enquiries", async (req, res) => {
    const input = parseRequest(enquirySchema, req.body);
    const receipt = await service.submit(input, {
      clientAddress: trustsProxy ? (req.ip ?? null) : null,
    });
    res
      .status(receipt.stored ? 201 : 200)
      .json({ data: { received: true, reference: receipt.reference } });
  });

  return router;
}
