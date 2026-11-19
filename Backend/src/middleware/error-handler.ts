import type { ErrorRequestHandler, RequestHandler } from "express";

import { describeDatabaseError, isDatabaseUnavailableError } from "../db/database.ts";
import { AppError, RateLimitedError, ValidationError, type ApiErrorBody } from "../lib/errors.ts";

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(new AppError(404, "NOT_FOUND", "The requested resource does not exist."));
};

/** Errors raised by `express.json()` carry a `type` and an HTTP `status`. */
function fromBodyParser(error: unknown): AppError | null {
  const type = (error as { type?: unknown } | null)?.type;
  if (type === "entity.parse.failed") {
    return new AppError(400, "INVALID_JSON", "The request body is not valid JSON.");
  }
  if (type === "entity.too.large") {
    return new AppError(413, "PAYLOAD_TOO_LARGE", "The request body is too large.");
  }
  if (type === "encoding.unsupported" || type === "charset.unsupported") {
    return new AppError(415, "UNSUPPORTED_MEDIA_TYPE", "The request encoding is not supported.");
  }
  return null;
}

/**
 * Converts every failure into the API error envelope. Unknown errors are
 * logged in full on the server and reported to the client as a generic 500.
 */
export const errorHandler: ErrorRequestHandler = (error: unknown, req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  let known = error instanceof AppError ? error : fromBodyParser(error);
  if (known === null && isDatabaseUnavailableError(error)) {
    // An outage, not a bug: report 503 so clients and gateways can retry.
    req.log.error({ db: describeDatabaseError(error) }, "PostgreSQL unavailable during request");
    known = new AppError(503, "SERVICE_UNAVAILABLE", "The service is temporarily unavailable.");
  }
  if (known === null) {
    const failedSql = (error as { query?: unknown } | null)?.query;
    if (typeof failedSql === "string") {
      // A query failed for a reason other than an outage (a bug, or a missing migration).
      // Log the statement and the driver's error, but not its parameters: they are request input.
      req.log.error({ db: describeDatabaseError(error), sql: failedSql }, "Database query failed");
    } else {
      req.log.error({ err: error }, "Unhandled request error");
    }
  }

  if (known instanceof RateLimitedError) {
    res.setHeader("Retry-After", String(known.retryAfterSeconds));
  }

  const body: ApiErrorBody = {
    error: {
      code: known?.code ?? "INTERNAL_ERROR",
      message: known?.message ?? "An unexpected error occurred.",
      requestId: req.id,
      ...(known instanceof ValidationError ? { details: known.details } : {}),
    },
  };
  res.status(known?.status ?? 500).json(body);
};
