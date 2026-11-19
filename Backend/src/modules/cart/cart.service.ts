import {
  lineLimit,
  type CartLineRecord,
  type CartOwner,
  type CartRepository,
} from "../../db/repositories/cart.repository.ts";
import { AppError } from "../../lib/errors.ts";
import { newToken, sha256Hex, TOKEN_PATTERN } from "../identity/secrets.ts";

/*
 * The shopping cart, as customers see it.
 *
 * Ownership: a signed-in customer's cart is found by their session; a guest's
 * by an opaque cookie (256 random bits, stored only as SHA-256). Neither is
 * ever taken from a request body or URL, so no request can name another cart.
 *
 * Prices: every amount is integer paise read from the catalogue when the cart
 * is shown. The client never sends a price. The total is a subtotal of the
 * lines that can be bought now; there is no tax, delivery or discount yet.
 */

/** Guest carts last 60 days from their last change. */
export const GUEST_CART_TTL_MS = 60 * 24 * 60 * 60 * 1000;

export interface CartContext {
  customerId: string | null;
  /** The guest cart cookie's value, if the browser sent one. */
  guestToken: string | null;
}

interface Money {
  currency: "INR";
  amountPaise: number;
}
const inr = (amountPaise: number): Money => ({ currency: "INR", amountPaise });

export type LineStatus = "available" | "sold_out" | "unavailable";
export type LineIssue = "unavailable" | "sold_out" | "exceeds_stock" | "price_changed" | null;

export interface CartLine {
  id: string;
  sku: string;
  product: { name: string; slug: string; productType: "standard" | "one_of_a_kind" };
  color: string;
  size: { shape: string; widthMm: number; lengthMm: number };
  /** Candidate photographs, best first; the storefront shows the first whose file it has. */
  images: { assetKey: string; alt: string; widthPx: number | null; heightPx: number | null }[];
  quantity: number;
  /** The most of this piece the bag may hold right now (0 when it cannot be bought). */
  maxQuantity: number;
  unitPrice: Money;
  /** Null when the line cannot be bought now. */
  lineTotal: Money | null;
  status: LineStatus;
  issue: LineIssue;
  /** Set when the price changed since the piece was added. */
  previousUnitPrice: Money | null;
}

export interface CartView {
  lines: CartLine[];
  /** Pieces in the bag, counting quantities. */
  count: number;
  /** Lines that can be bought now, at the quantities that can be sold. */
  subtotal: Money;
  hasIssues: boolean;
}

export interface CartService {
  view(context: CartContext): Promise<CartView>;
  add(
    context: CartContext,
    input: { sku: string; quantity: number; requestKey?: string | undefined },
  ): Promise<{ view: CartView; newGuestToken: string | null }>;
  update(context: CartContext, itemId: string, quantity: number): Promise<CartView>;
  remove(context: CartContext, itemId: string): Promise<CartView>;
  /** Moves a guest's cart into the customer's on sign-in; harmless to repeat. */
  merge(guestToken: string, customerId: string): Promise<void>;
}

const EMPTY: CartView = { lines: [], count: 0, subtotal: inr(0), hasIssues: false };

function toLine(record: CartLineRecord): CartLine {
  const sellable = record.published && record.active;
  const limit = sellable ? lineLimit(record) : 0;
  const status: LineStatus = !sellable ? "unavailable" : limit === 0 ? "sold_out" : "available";
  const issue: LineIssue =
    status === "unavailable"
      ? "unavailable"
      : status === "sold_out"
        ? "sold_out"
        : record.quantity > limit
          ? "exceeds_stock"
          : record.unitPricePaiseAtAdd !== record.pricePaise
            ? "price_changed"
            : null;
  const billable = status === "available" ? Math.min(record.quantity, limit) : 0;
  return {
    id: record.id,
    sku: record.sku,
    product: {
      name: record.productName,
      slug: record.productSlug,
      productType: record.productType,
    },
    color: record.colorName,
    size: { shape: record.shape, widthMm: record.widthMm, lengthMm: record.lengthMm },
    images: record.images.map((image) => ({
      assetKey: image.storageKey,
      alt: image.altText,
      widthPx: image.widthPx,
      heightPx: image.heightPx,
    })),
    quantity: record.quantity,
    maxQuantity: limit,
    unitPrice: inr(record.pricePaise),
    lineTotal: status === "available" ? inr(record.pricePaise * billable) : null,
    status,
    issue,
    previousUnitPrice:
      record.unitPricePaiseAtAdd !== record.pricePaise ? inr(record.unitPricePaiseAtAdd) : null,
  };
}

function summarise(records: CartLineRecord[]): CartView {
  const lines = records.map(toLine);
  return {
    lines,
    count: lines.reduce((total, line) => total + line.quantity, 0),
    subtotal: inr(lines.reduce((total, line) => total + (line.lineTotal?.amountPaise ?? 0), 0)),
    hasIssues: lines.some((line) => line.issue !== null && line.issue !== "price_changed"),
  };
}

function ownerOf(context: CartContext): CartOwner | null {
  if (context.customerId !== null) return { kind: "customer", customerId: context.customerId };
  if (context.guestToken !== null && TOKEN_PATTERN.test(context.guestToken)) {
    return { kind: "guest", tokenHash: sha256Hex(context.guestToken) };
  }
  return null;
}

const notFound = () => new AppError(404, "ITEM_NOT_FOUND", "That item is no longer in your bag.");

export function createCartService(repository: CartRepository): CartService {
  async function viewFor(owner: CartOwner | null): Promise<CartView> {
    if (owner === null) return EMPTY;
    const cartId = await repository.findCartId(owner);
    return cartId === null ? EMPTY : summarise(await repository.lines(cartId));
  }

  return {
    view(context) {
      return viewFor(ownerOf(context));
    },

    async add(context, { sku, quantity, requestKey }) {
      // A guest whose cart is missing or expired gets a new one, and a new
      // cookie, with this piece. The token is only used if the cart is created.
      const owner = ownerOf(context);
      const candidate = owner === null || owner.kind === "guest" ? newToken() : null;
      const result = await repository.add({
        owner: owner ?? { kind: "guest", tokenHash: candidate?.hash ?? "" },
        createGuestWith: candidate?.hash ?? null,
        sku,
        quantity,
        requestKey: requestKey ?? null,
        guestTtlMs: GUEST_CART_TTL_MS,
      });
      if (!result.ok) {
        switch (result.reason) {
          case "not_found":
            throw new AppError(404, "VARIANT_NOT_FOUND", "This piece is no longer available.");
          case "unavailable":
            throw new AppError(409, "VARIANT_UNAVAILABLE", "This size is currently unavailable.");
          case "sold_out":
            throw new AppError(409, "SOLD_OUT", "This size is sold out.");
          case "cart_full":
            throw new AppError(409, "CART_FULL", "Your bag can hold up to 20 different pieces.");
          case "exceeds_stock":
            throw new AppError(
              409,
              "QUANTITY_UNAVAILABLE",
              result.inCart >= result.limit
                ? `Your bag already holds all ${result.limit} available.`
                : `Only ${result.limit} available.`,
            );
        }
      }
      const created = result.createdGuest && candidate !== null;
      return {
        view: await viewFor(created ? { kind: "guest", tokenHash: candidate.hash } : owner),
        newGuestToken: created ? candidate.token : null,
      };
    },

    async update(context, itemId, quantity) {
      const owner = ownerOf(context);
      if (owner === null) throw notFound();
      const result = await repository.update({
        owner,
        itemId,
        quantity,
        guestTtlMs: GUEST_CART_TTL_MS,
      });
      if (!result.ok) {
        if (result.reason === "not_found") throw notFound();
        throw new AppError(
          409,
          "QUANTITY_UNAVAILABLE",
          result.limit === 0
            ? "This piece cannot be bought at the moment."
            : `Only ${result.limit} available.`,
        );
      }
      return viewFor(owner);
    },

    async remove(context, itemId) {
      const owner = ownerOf(context);
      if (owner !== null) await repository.remove({ owner, itemId });
      // Removing something already gone is not an error: the bag is as asked.
      return viewFor(owner);
    },

    async merge(guestToken, customerId) {
      if (!TOKEN_PATTERN.test(guestToken)) return;
      await repository.merge(sha256Hex(guestToken), customerId);
    },
  };
}
