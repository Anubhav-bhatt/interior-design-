import { sql } from "drizzle-orm";
import {
  bigint,
  char,
  check,
  index,
  integer,
  pgTable,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import { id, timestamps, timestamptz } from "./columns.ts";
import { customers } from "./identity.ts";
import { productVariants } from "./products.ts";

/*
 * Shopping carts (Phase 07).
 *
 * A cart belongs to exactly one owner: a signed-in customer (one cart each),
 * or a guest identified by an opaque cookie whose SHA-256 is stored here.
 * Items reference variants; prices are never trusted from the client and are
 * always read from the catalogue when the cart is shown. The price at the
 * time of adding is kept only to tell the customer when it has changed.
 * Carts never reserve stock: `inventory_levels` is not touched.
 */

export const carts = pgTable(
  "carts",
  {
    id: id(),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "cascade" }),
    /** SHA-256 of the guest cart cookie. The cookie value itself is never stored. */
    guestTokenHash: char("guest_token_hash", { length: 64 }),
    /** Guest carts expire this long after their last change; customer carts do not. */
    expiresAt: timestamptz("expires_at"),
    ...timestamps(),
  },
  (t) => [
    unique("carts_customer_unique").on(t.customerId),
    unique("carts_guest_token_unique").on(t.guestTokenHash),
    check("carts_one_owner", sql`(${t.customerId} IS NULL) <> (${t.guestTokenHash} IS NULL)`),
    check("carts_guest_expiry", sql`${t.guestTokenHash} IS NULL OR ${t.expiresAt} IS NOT NULL`),
    check(
      "carts_guest_token_format",
      sql`${t.guestTokenHash} IS NULL OR ${t.guestTokenHash} ~ '^[0-9a-f]{64}$'`,
    ),
    index("carts_expires_idx").on(t.expiresAt),
  ],
);

export const cartItems = pgTable(
  "cart_items",
  {
    id: id(),
    cartId: uuid("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "cascade" }),
    quantity: integer("quantity").notNull(),
    /** The catalogue price when last added or changed; only used to flag price changes. */
    unitPricePaiseAtAdd: bigint("unit_price_paise_at_add", { mode: "number" }).notNull(),
    /** The client's key for the last "add" applied, so a retried request is not counted twice. */
    lastRequestKey: text("last_request_key"),
    ...timestamps(),
  },
  (t) => [
    unique("cart_items_variant_unique").on(t.cartId, t.variantId),
    check("cart_items_quantity_range", sql`${t.quantity} BETWEEN 1 AND 10`),
    check("cart_items_price_nonnegative", sql`${t.unitPricePaiseAtAdd} >= 0`),
    check(
      "cart_items_request_key_length",
      sql`${t.lastRequestKey} IS NULL OR char_length(${t.lastRequestKey}) <= 64`,
    ),
    index("cart_items_variant_idx").on(t.variantId),
  ],
);
