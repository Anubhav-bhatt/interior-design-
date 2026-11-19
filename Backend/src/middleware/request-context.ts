import { randomUUID } from "node:crypto";

import type { RequestHandler } from "express";

import type { Logger } from "../lib/logger.ts";

declare module "express-serve-static-core" {
  interface Request {
    /** Correlation ID, echoed in the `X-Request-Id` response header and in error bodies. */
    id: string;
    /** Logger bound to this request's ID. */
    log: Logger;
  }
}

// An upstream gateway may supply the ID; anything that does not look like one is replaced.
const TRUSTED_REQUEST_ID = /^[A-Za-z0-9_-]{8,64}$/;

/**
 * Assigns each request an ID and a child logger, and writes one structured log
 * line when the response completes. Only the path is logged, never the query
 * string, headers or body.
 */
export function requestContext(logger: Logger): RequestHandler {
  return (req, res, next) => {
    const incoming = req.get("x-request-id");
    req.id = incoming !== undefined && TRUSTED_REQUEST_ID.test(incoming) ? incoming : randomUUID();
    req.log = logger.child({ requestId: req.id });
    res.setHeader("X-Request-Id", req.id);

    // Captured now: nested routers rewrite `req.url` relative to their mount point.
    const path = req.path;
    const startedAt = process.hrtime.bigint();
    res.on("close", () => {
      const fields = {
        method: req.method,
        path,
        status: res.statusCode,
        durationMs: Number((process.hrtime.bigint() - startedAt) / 1_000_000n),
      };
      if (!res.writableFinished) {
        req.log.warn(fields, "Request aborted");
      } else if (path.startsWith("/api/v1/health/")) {
        // Probes run every few seconds; keep them out of the default log level.
        req.log.debug(fields, "Request completed");
      } else {
        req.log.info(fields, "Request completed");
      }
    });

    next();
  };
}
