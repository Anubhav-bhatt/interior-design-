import express, { type Express } from "express";
import helmet from "helmet";

import type { Logger } from "./lib/logger.ts";
import { errorHandler, notFoundHandler } from "./middleware/error-handler.ts";
import { requestContext } from "./middleware/request-context.ts";
import { createV1Router, type V1Dependencies } from "./routes/v1.ts";

export interface AppDependencies extends V1Dependencies {
  logger: Logger;
  /**
   * Proxy hops whose X-Forwarded-For is trusted for the client address. 0 (the
   * default) trusts none, so a client cannot choose the address it is counted under.
   */
  trustProxy?: number;
}

/**
 * Builds the Express application without binding a port, so tests and the
 * server entry point share exactly the same middleware stack.
 *
 * No CORS middleware is installed: the frontend reaches the API through a
 * same-origin `/api` path (Vite proxy in development, gateway in production).
 */
export function createApp(deps: AppDependencies): Express {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", deps.trustProxy ?? 0);

  app.use(requestContext(deps.logger));
  app.use(
    helmet({
      // This service returns JSON only, so nothing may be loaded or framed.
      contentSecurityPolicy: {
        useDefaults: false,
        directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
      },
      frameguard: { action: "deny" },
    }),
  );
  // Account and cart requests are a few fields: anything larger is refused before it is read.
  app.use(["/api/v1/auth", "/api/v1/account", "/api/v1/cart"], express.json({ limit: "8kb" }));
  // An enquiry is a few fields and a message of at most 4,000 characters.
  app.use("/api/v1/enquiries", express.json({ limit: "16kb" }));
  app.use(express.json({ limit: "100kb" }));

  app.use("/api/v1", createV1Router(deps));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
