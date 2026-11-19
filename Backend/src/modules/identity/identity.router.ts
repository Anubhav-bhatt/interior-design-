import { Router, type Request, type RequestHandler, type Response } from "express";

import type { CustomerRecord } from "../../db/repositories/identity.repository.ts";
import { AppError } from "../../lib/errors.ts";
import { parseRequest } from "../catalog/catalog.schemas.ts";
import { clearedSessionCookie, readCookie, sessionCookie, sessionCookieName } from "./cookies.ts";
import {
  loginSchema,
  passwordChangeSchema,
  profileSchema,
  registerSchema,
  resetConfirmSchema,
  resetRequestSchema,
  verifyConfirmSchema,
} from "./identity.schemas.ts";
import type {
  Authenticated,
  ClientContext,
  IdentityService,
  IssuedSession,
} from "./identity.service.ts";

declare module "express-serve-static-core" {
  interface Request {
    /** The live session behind this request's cookie, once resolved. */
    auth?: Authenticated | null;
    /** The session cookie's value as sent, valid or not. */
    sessionToken?: string | null;
  }
}

export interface IdentityHttpOptions {
  /** Origins allowed to make state-changing requests. */
  allowedOrigins: readonly string[];
  cookieSecure: boolean;
  /** True when Express's `trust proxy` is configured, so `req.ip` is the real client. */
  trustsProxy: boolean;
  /** Other modules' work on signing in and out (Phase 07: the guest cart merge). */
  hooks?: {
    afterSignIn?: (req: Request, res: Response, customerId: string) => Promise<void>;
    afterSignOut?: (req: Request, res: Response) => void;
  };
}

/** The customer as the API describes them: no internal IDs, statuses or secrets. */
export function publicCustomer(customer: CustomerRecord) {
  return {
    email: customer.email,
    name: customer.name,
    emailVerified: customer.emailVerifiedAt !== null,
    memberSince: customer.createdAt.toISOString(),
  };
}

const UNSAFE = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * CSRF protection for cookie-authenticated requests: every state-changing
 * request must carry an Origin header naming an allowed origin (browsers send
 * it on every cross-origin and same-origin POST), must not be marked
 * cross-site by Fetch Metadata, and must be JSON, which a cross-site HTML form
 * cannot send. SameSite=Lax cookies are the second layer.
 */
export function requireTrustedOrigin(allowed: readonly string[]): RequestHandler {
  return (req, _res, next) => {
    if (!UNSAFE.has(req.method)) {
      next();
      return;
    }
    const origin = req.get("origin");
    if (
      origin === undefined ||
      !allowed.includes(origin) ||
      req.get("sec-fetch-site") === "cross-site"
    ) {
      next(new AppError(403, "FORBIDDEN_ORIGIN", "This request did not come from the storefront."));
      return;
    }
    // A DELETE may have no body at all; any body that is sent must be JSON.
    const hasBody =
      (req.get("content-length") ?? "0") !== "0" || req.get("transfer-encoding") !== undefined;
    if ((req.method !== "DELETE" || hasBody) && !req.is("application/json")) {
      next(new AppError(415, "UNSUPPORTED_MEDIA_TYPE", "Send this request as JSON."));
      return;
    }
    next();
  };
}

/** Responses about a customer are never stored by browsers or shared caches. */
export const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Vary", "Cookie");
  next();
};

export function createIdentityRouter(
  service: IdentityService,
  options: IdentityHttpOptions,
): Router {
  const cookieName = sessionCookieName(options.cookieSecure);
  const setSession = (res: Response, issued: IssuedSession): void => {
    res.append(
      "Set-Cookie",
      sessionCookie(issued.token, issued.expiresAt, { secure: options.cookieSecure }),
    );
  };
  const clearSession = (res: Response): void => {
    res.append("Set-Cookie", clearedSessionCookie({ secure: options.cookieSecure }));
  };
  const client = (req: { ip?: string | undefined }): ClientContext => ({
    clientAddress: options.trustsProxy ? (req.ip ?? null) : null,
  });

  const resolveSession: RequestHandler = async (req, _res, next) => {
    req.sessionToken = readCookie(req.get("cookie"), cookieName);
    req.auth = req.sessionToken === null ? null : await service.authenticate(req.sessionToken);
    next();
  };

  /** 401 without a live session; a cookie that no longer works is cleared. */
  const requireAuth: RequestHandler = (req, res, next) => {
    if (req.auth !== null && req.auth !== undefined) {
      next();
      return;
    }
    if (req.sessionToken !== null && req.sessionToken !== undefined) clearSession(res);
    next(new AppError(401, "UNAUTHENTICATED", "Sign in to continue."));
  };

  const auth = (req: { auth?: Authenticated | null }): Authenticated => {
    if (req.auth === null || req.auth === undefined)
      throw new AppError(401, "UNAUTHENTICATED", "Sign in to continue.");
    return req.auth;
  };

  const router = Router();
  router.use(
    ["/auth", "/account"],
    noStore,
    requireTrustedOrigin(options.allowedOrigins),
    resolveSession,
  );

  router.post("/auth/register", async (req, res) => {
    const input = parseRequest(registerSchema, req.body);
    const issued = await service.register(input, client(req));
    setSession(res, issued);
    await options.hooks?.afterSignIn?.(req, res, issued.customer.id);
    res.status(201).json({ data: { customer: publicCustomer(issued.customer) } });
  });

  router.post("/auth/login", async (req, res) => {
    const input = parseRequest(loginSchema, req.body);
    const issued = await service.signIn(input, client(req), req.sessionToken ?? null);
    setSession(res, issued);
    await options.hooks?.afterSignIn?.(req, res, issued.customer.id);
    res.json({ data: { customer: publicCustomer(issued.customer) } });
  });

  router.post("/auth/logout", async (req, res) => {
    if (req.sessionToken !== null && req.sessionToken !== undefined)
      await service.signOut(req.sessionToken);
    clearSession(res);
    options.hooks?.afterSignOut?.(req, res);
    res.status(204).end();
  });

  router.get("/auth/session", requireAuth, (req, res) => {
    const { customer, session } = auth(req);
    res.json({
      data: {
        customer: publicCustomer(customer),
        session: {
          signedInAt: session.createdAt.toISOString(),
          expiresAt: session.expiresAt.toISOString(),
        },
      },
    });
  });

  router.post("/auth/email-verification", requireAuth, async (req, res) => {
    const outcome = await service.sendEmailVerification(auth(req));
    res.status(outcome === "sent" ? 202 : 200).json({ data: { status: outcome } });
  });

  router.post("/auth/email-verification/confirm", async (req, res) => {
    const { token } = parseRequest(verifyConfirmSchema, req.body);
    await service.confirmEmail(token);
    res.json({ data: { verified: true } });
  });

  router.post("/auth/password-reset", async (req, res) => {
    const { email } = parseRequest(resetRequestSchema, req.body);
    await service.requestPasswordReset(email, client(req));
    res.status(202).json({ data: { accepted: true } });
  });

  router.post("/auth/password-reset/confirm", async (req, res) => {
    const { token, password } = parseRequest(resetConfirmSchema, req.body);
    await service.resetPassword(token, password);
    // Every session ended; this browser's cookie goes too.
    clearSession(res);
    res.json({ data: { reset: true } });
  });

  router.get("/account/profile", requireAuth, async (req, res) => {
    const { customer, liveSessions } = await service.account(auth(req));
    res.json({ data: { customer: publicCustomer(customer), liveSessions } });
  });

  router.patch("/account/profile", requireAuth, async (req, res) => {
    const { name } = parseRequest(profileSchema, req.body);
    const customer = await service.updateProfile(auth(req), { name });
    res.json({ data: { customer: publicCustomer(customer) } });
  });

  router.post("/account/password", requireAuth, async (req, res) => {
    const input = parseRequest(passwordChangeSchema, req.body);
    const issued = await service.changePassword(auth(req), input);
    setSession(res, issued);
    res.json({ data: { customer: publicCustomer(issued.customer) } });
  });

  router.post("/account/sessions/sign-out-others", requireAuth, async (req, res) => {
    const ended = await service.signOutOthers(auth(req));
    res.json({ data: { signedOut: ended } });
  });

  return router;
}
