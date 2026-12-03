import { z } from "zod";

import {
  accountApi,
  AccountUnavailableError,
  mayHaveBag,
  type AccountReply,
} from "../account/api.server";
import { anyDemonstration } from "../catalog/demonstration";
import { formatInr, formatSize } from "../catalog/format";
import type { ResolvedImage } from "../catalog/types";
import { resolveImage } from "../media/resolve.server";
import {
  EMPTY_BAG,
  type AddToBagResult,
  type Bag,
  type BagActionResult,
  type BagLine,
} from "./types";

/*
 * The storefront's side of the shopping bag.
 *
 * Browsers never call the cart API. Pages and forms are handled by this
 * server, which forwards only the session and guest-bag cookies, passes the
 * API's cookie changes back unchanged, and turns the API's answer into the
 * text and images the components show. Every amount comes from the API in
 * integer paise; nothing here adds, multiplies or trusts a submitted price.
 */

const money = z.object({ currency: z.literal("INR"), amountPaise: z.number().int().min(0) });

const lineSchema = z.object({
  id: z.uuid(),
  sku: z.string().regex(/^[A-Z0-9]+(-[A-Z0-9]+)*$/),
  product: z.object({
    name: z.string(),
    slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
    productType: z.enum(["standard", "one_of_a_kind"]),
  }),
  color: z.string(),
  size: z.object({ shape: z.string(), widthMm: z.number(), lengthMm: z.number() }),
  images: z.array(
    z.object({
      assetKey: z.string(),
      alt: z.string(),
      widthPx: z.number().nullable(),
      heightPx: z.number().nullable(),
    }),
  ),
  quantity: z.number().int().min(1),
  maxQuantity: z.number().int().min(0),
  unitPrice: money,
  lineTotal: money.nullable(),
  status: z.enum(["available", "sold_out", "unavailable"]),
  issue: z.enum(["unavailable", "sold_out", "exceeds_stock", "price_changed"]).nullable(),
  previousUnitPrice: money.nullable(),
});

export const cartSchema = z.object({
  lines: z.array(lineSchema),
  count: z.number().int().min(0),
  subtotal: money,
  hasIssues: z.boolean(),
});

type ApiLine = z.infer<typeof lineSchema>;

function noteFor(line: ApiLine): string | null {
  switch (line.issue) {
    case "unavailable":
      return "No longer available";
    case "sold_out":
      return "Sold out";
    case "exceeds_stock":
      return `Only ${line.maxQuantity} available`;
    case "price_changed":
      return line.previousUnitPrice === null
        ? "Price updated"
        : `Price updated from ${formatInr(line.previousUnitPrice.amountPaise)}`;
    case null:
      return null;
  }
}

function toLine(line: ApiLine): BagLine {
  // The first candidate whose file exists: the variant's own photograph, else the product's.
  let image: ResolvedImage | null = null;
  for (const candidate of line.images) {
    image = resolveImage(candidate);
    if (image !== null) break;
  }
  return {
    id: line.id,
    href: `/products/${line.product.slug}?variant=${line.sku}`,
    name: line.product.name,
    detail: `${line.color} · ${formatSize(line.size).metric}`,
    image,
    quantity: line.quantity,
    maxQuantity: line.maxQuantity,
    oneOfAKind: line.product.productType === "one_of_a_kind",
    unitPriceText: formatInr(line.unitPrice.amountPaise),
    lineTotalText: line.lineTotal === null ? null : formatInr(line.lineTotal.amountPaise),
    canBuy: line.status === "available",
    note: noteFor(line),
  };
}

/** Validates the API's answer and prepares it for display. */
export function toBag(input: unknown): Bag {
  const cart = cartSchema.parse(input);
  const lines = cart.lines.map(toLine);
  return {
    lines,
    count: cart.count,
    subtotalText: formatInr(cart.subtotal.amountPaise),
    hasIssues: cart.hasIssues,
    demonstration:
      lines.some((line) => line.image?.demonstration === true) ||
      anyDemonstration(cart.lines.map((line) => line.product)),
  };
}

function bagFrom(reply: AccountReply<unknown>): Bag {
  try {
    return toBag(reply.data);
  } catch {
    // An answer that breaks the contract is an outage, not an empty bag.
    throw new AccountUnavailableError();
  }
}

/**
 * The customer's bag. A browser with neither a session nor a guest bag cannot
 * have one, so the API is not asked.
 */
export async function loadBag(request: Request): Promise<{ bag: Bag; setCookies: string[] }> {
  if (!mayHaveBag(request)) return { bag: EMPTY_BAG, setCookies: [] };
  const reply = await accountApi(request, "/cart");
  if (reply.status !== 200) throw new AccountUnavailableError();
  return { bag: bagFrom(reply), setCookies: reply.setCookies };
}

const BAG_COUNT_COOKIES = ["__Host-cc_bag", "cc_bag"];

/**
 * The number of pieces in the bag, from the small cookie the cart API keeps
 * up to date. Reading it costs nothing, so every page can show the count
 * without asking the API. Null when the browser has no such cookie.
 */
export function bagCountCookie(request: Request): number | null {
  const header = request.headers.get("cookie");
  if (header === null) return null;
  for (const pair of header.split(";")) {
    const [name = "", value = ""] = pair.trim().split("=");
    if (BAG_COUNT_COOKIES.includes(name) && /^\d{1,3}$/.test(value)) return Number(value);
  }
  return null;
}

const EXPIRED = "This page has expired. Reload it and try again.";
const UNREACHABLE = "We could not reach your bag just now. Please try again in a moment.";

/** A sentence for the customer when the API declines a change. */
function problemText(reply: AccountReply<unknown>, fallback: string): string {
  if (reply.status === 403) return EXPIRED;
  // 404 and 409 carry sentences written for customers: "This size is sold out."
  if ((reply.status === 404 || reply.status === 409) && reply.problem !== null) {
    return reply.problem.message;
  }
  return fallback;
}

export interface BagMutation<T> {
  result: T;
  status: number;
  setCookies: string[];
  /** Pieces in the bag after the change; null when nothing changed or the answer did not say. */
  count: number | null;
}

const countSchema = z.object({ count: z.number().int().min(0) });
const countFrom = (reply: AccountReply<unknown>): number | null =>
  countSchema.safeParse(reply.data).data?.count ?? null;

const REQUEST_KEY = /^[A-Za-z0-9_-]{8,64}$/;
const SKU = /^[A-Z0-9]+(-[A-Z0-9]+)*$/;
const ITEM_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Adds one of a variant. The price is whatever the catalogue says; none is sent. */
export async function addToBag(
  request: Request,
  sku: string,
  requestKey: string,
): Promise<BagMutation<AddToBagResult>> {
  if (!SKU.test(sku) || sku.length > 64) {
    return {
      result: { ok: false, sku, message: "This piece is no longer available." },
      status: 400,
      setCookies: [],
      count: null,
    };
  }
  try {
    const reply = await accountApi(request, "/cart/items", {
      method: "POST",
      body: { sku, quantity: 1, ...(REQUEST_KEY.test(requestKey) ? { requestKey } : {}) },
    });
    if (reply.status === 200) {
      return {
        result: { ok: true, sku, message: "Added to your bag." },
        status: 200,
        setCookies: reply.setCookies,
        count: countFrom(reply),
      };
    }
    return {
      result: {
        ok: false,
        sku,
        message: problemText(reply, "This piece could not be added. Please try again."),
      },
      status: reply.status === 404 || reply.status === 409 ? reply.status : 400,
      setCookies: reply.setCookies,
      count: null,
    };
  } catch (error) {
    if (!(error instanceof AccountUnavailableError)) throw error;
    return {
      result: { ok: false, sku, message: UNREACHABLE },
      status: 503,
      setCookies: [],
      count: null,
    };
  }
}

/** Changes a line's quantity, or removes the line. The API decides whether the line is the customer's. */
export async function changeBag(
  request: Request,
  change:
    { intent: "update"; itemId: string; quantity: number } | { intent: "remove"; itemId: string },
): Promise<BagMutation<BagActionResult>> {
  const { itemId } = change;
  const failed = (message: string, status: number, setCookies: string[] = []) => ({
    result: { ok: false, message, itemId },
    status,
    setCookies,
    count: null,
  });
  if (!ITEM_ID.test(itemId)) return failed("That item is no longer in your bag.", 404);
  if (change.intent === "update" && !(Number.isInteger(change.quantity) && change.quantity >= 1)) {
    return failed("Choose a quantity of at least 1.", 400);
  }
  try {
    const reply =
      change.intent === "update"
        ? await accountApi(request, `/cart/items/${itemId}`, {
            method: "PATCH",
            body: { quantity: change.quantity },
          })
        : await accountApi(request, `/cart/items/${itemId}`, { method: "DELETE" });
    if (reply.status === 200) {
      return {
        result: { ok: true, message: null, itemId },
        status: 200,
        setCookies: reply.setCookies,
        count: countFrom(reply),
      };
    }
    return failed(
      problemText(reply, "Your bag could not be updated. Please try again."),
      reply.status === 404 || reply.status === 409 ? reply.status : 400,
      reply.setCookies,
    );
  } catch (error) {
    if (!(error instanceof AccountUnavailableError)) throw error;
    return failed(UNREACHABLE, 503);
  }
}
