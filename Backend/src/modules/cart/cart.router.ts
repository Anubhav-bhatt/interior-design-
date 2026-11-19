import { Router, type Request, type RequestHandler, type Response } from "express";
import { z } from "zod";

import { describeDatabaseError } from "../../db/database.ts";
import { AppError } from "../../lib/errors.ts";
import { parseRequest } from "../catalog/catalog.schemas.ts";
import { readCookie, sessionCookieName } from "../identity/cookies.ts";
import { noStore, requireTrustedOrigin } from "../identity/identity.router.ts";
import type { IdentityService } from "../identity/identity.service.ts";
import {
  GUEST_CART_TTL_MS,
  type CartContext,
  type CartService,
  type CartView,
} from "./cart.service.ts";

/*
 * GET    /cart                  the bag (never creates one)
 * POST   /cart/items            { sku, quantity, requestKey? } add a piece
 * PATCH  /cart/items/:itemId    { quantity } change a quantity
 * DELETE /cart/items/:itemId    remove a line
 *
 * Every response is the whole bag, `no-store`, and refreshes the small
 * `cc_bag` cookie that lets the storefront show the bag count without asking
 * the API on every page. A guest's count is kept as long as their bag (60
 * days); a customer's no longer than their session could last.
 */

const MAX_AGE_SECONDS = Math.floor(GUEST_CART_TTL_MS / 1000);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const cartCookieName = (secure: boolean): string => (secure ? "__Host-cc_cart" : "cc_cart");
export const bagCookieName = (secure: boolean): string => (secure ? "__Host-cc_bag" : "cc_bag");

function cookie(name: string, value: string, maxAge: number, secure: boolean): string {
  return [
    `${name}=${value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
    ...(maxAge === 0 ? ["Expires=Thu, 01 Jan 1970 00:00:00 GMT"] : []),
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}

const addSchema = z.strictObject({
  sku: z
    .string()
    .max(64)
    .regex(/^[A-Z0-9]+(-[A-Z0-9]+)*$/, "Not a valid product option"),
  quantity: z.number().int().min(1).max(10).default(1),
  /** A key the client generates per intended add; a retried request with the same key counts once. */
  requestKey: z
    .string()
    .regex(/^[A-Za-z0-9_-]{8,64}$/)
    .optional(),
});

const updateSchema = z.strictObject({ quantity: z.number().int().min(1).max(10) });

export interface CartHttpOptions {
  allowedOrigins: readonly string[];
  cookieSecure: boolean;
  /** How long a session may sit idle. A customer's bag count is remembered no longer than that. */
  sessionIdleMs: number;
}

/**
 * How long the browser keeps a signed-in customer's bag count: never past the
 * point at which their session would end, so a header cannot go on showing
 * the count of an account that is no longer signed in. Once the cookie is
 * gone, the storefront asks for the bag again and gets the true answer.
 */
function customerCountSeconds(sessionIdleMs: number, sessionExpiresAt?: Date): number {
  const untilExpiry =
    sessionExpiresAt === undefined
      ? Number.POSITIVE_INFINITY
      : sessionExpiresAt.getTime() - Date.now();
  return Math.max(60, Math.floor(Math.min(sessionIdleMs, untilExpiry, GUEST_CART_TTL_MS) / 1000));
}

/** Sets the bag-count cookie to match a view of the bag. */
export function writeBagCount(
  res: Response,
  view: CartView,
  secure: boolean,
  maxAgeSeconds: number = MAX_AGE_SECONDS,
): void {
  res.append(
    "Set-Cookie",
    cookie(bagCookieName(secure), String(view.count), maxAgeSeconds, secure),
  );
}

/**
 * What the identity routes do for the cart: on sign-in, a guest's bag joins
 * the customer's (once, in one transaction) and the guest cookie is cleared;
 * on sign-out, the count shown in the header is cleared so the next person
 * at this browser sees an empty bag.
 */
export function cartIdentityHooks(
  service: CartService,
  { cookieSecure: secure, sessionIdleMs }: Pick<CartHttpOptions, "cookieSecure" | "sessionIdleMs">,
) {
  return {
    async afterSignIn(req: Request, res: Response, customerId: string): Promise<void> {
      const guestToken = readCookie(req.get("cookie"), cartCookieName(secure));
      try {
        if (guestToken !== null) {
          await service.merge(guestToken, customerId);
          res.append("Set-Cookie", cookie(cartCookieName(secure), "", 0, secure));
        }
        writeBagCount(
          res,
          await service.view({ customerId, guestToken: null }),
          secure,
          customerCountSeconds(sessionIdleMs),
        );
      } catch (error) {
        // The customer has signed in, and that must not fail because the bag could not be read.
        // If the merge did not happen the guest cookie is still in place, and the next cart
        // request merges the bag instead.
        req.log.warn(
          { db: describeDatabaseError(error) },
          "Bag was not brought up to date at sign-in; the next cart request will do it",
        );
      }
    },
    afterSignOut(_req: Request, res: Response): void {
      res.append("Set-Cookie", cookie(bagCookieName(secure), "", 0, secure));
    },
  };
}

export function createCartRouter(
  service: CartService,
  identity: IdentityService,
  { allowedOrigins, cookieSecure, sessionIdleMs }: CartHttpOptions,
): Router {
  const contexts = new WeakMap<Request, CartContext & { countSeconds: number }>();

  /** Who owns the bag: the signed-in customer, otherwise the guest cookie's cart. */
  const resolveOwner: RequestHandler = async (req, res, next) => {
    const header = req.get("cookie");
    const session = readCookie(header, sessionCookieName(cookieSecure));
    const auth = session === null ? null : await identity.authenticate(session);
    const guestToken = readCookie(header, cartCookieName(cookieSecure));
    if (auth !== null && guestToken !== null) {
      // Signed in but still holding a guest bag (for example, signed in elsewhere): fold it in.
      await service.merge(guestToken, auth.customer.id);
      res.append("Set-Cookie", cookie(cartCookieName(cookieSecure), "", 0, cookieSecure));
    }
    contexts.set(req, {
      customerId: auth?.customer.id ?? null,
      guestToken: auth === null ? guestToken : null,
      countSeconds:
        auth === null
          ? MAX_AGE_SECONDS
          : customerCountSeconds(sessionIdleMs, auth.session.expiresAt),
    });
    next();
  };

  const contextOf = (req: Request): CartContext =>
    contexts.get(req) ?? { customerId: null, guestToken: null };
  const itemId = (req: Request): string => {
    const value = req.params.itemId;
    if (typeof value !== "string" || !UUID.test(value))
      throw new AppError(404, "ITEM_NOT_FOUND", "That item is no longer in your bag.");
    return value;
  };
  const send = (req: Request, res: Response, view: CartView): void => {
    writeBagCount(res, view, cookieSecure, contexts.get(req)?.countSeconds);
    res.json({ data: view });
  };

  const router = Router();
  router.use("/cart", noStore, requireTrustedOrigin(allowedOrigins), resolveOwner);

  router.get("/cart", async (req, res) => {
    send(req, res, await service.view(contextOf(req)));
  });

  router.post("/cart/items", async (req, res) => {
    const input = parseRequest(addSchema, req.body);
    const { view, newGuestToken } = await service.add(contextOf(req), input);
    if (newGuestToken !== null) {
      res.append(
        "Set-Cookie",
        cookie(cartCookieName(cookieSecure), newGuestToken, MAX_AGE_SECONDS, cookieSecure),
      );
    }
    send(req, res, view);
  });

  router.patch("/cart/items/:itemId", async (req, res) => {
    const { quantity } = parseRequest(updateSchema, req.body);
    send(req, res, await service.update(contextOf(req), itemId(req), quantity));
  });

  router.delete("/cart/items/:itemId", async (req, res) => {
    send(req, res, await service.remove(contextOf(req), itemId(req)));
  });

  return router;
}
