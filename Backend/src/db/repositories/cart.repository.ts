import { sql, type SQL } from "drizzle-orm";

import type { Orm } from "../database.ts";

/*
 * Carts and their items.
 *
 * Every mutation runs in one transaction that first locks the cart row
 * (SELECT … FOR UPDATE), so concurrent requests for the same cart — a double
 * click, a retried request, a merge racing an add — are applied one after
 * another against fresh data. Stock and prices are read from the catalogue
 * inside that transaction. `inventory_levels` is only ever read: a cart does
 * not reserve anything.
 */

export const MAX_LINE_QUANTITY = 10;
export const MAX_LINES = 20;
/** Photographs offered per line: enough for the storefront to find one whose file exists. */
const MAX_LINE_IMAGES = 4;

type Tx = Parameters<Parameters<Orm["transaction"]>[0]>[0];
type Row = Record<string, unknown>;

const text = (value: unknown): string =>
  typeof value === "string"
    ? value
    : typeof value === "number"
      ? String(value)
      : JSON.stringify(value);
const num = (value: unknown): number => Number(value);
const ms = (milliseconds: number): SQL => sql`(${milliseconds}::bigint * interval '1 millisecond')`;

export type CartOwner =
  { kind: "customer"; customerId: string } | { kind: "guest"; tokenHash: string };

export interface CartLineRecord {
  id: string;
  quantity: number;
  unitPricePaiseAtAdd: number;
  sku: string;
  colorName: string;
  shape: string;
  widthMm: number;
  lengthMm: number;
  pricePaise: number;
  productType: "standard" | "one_of_a_kind";
  productSlug: string;
  productName: string;
  /** Product and variant are both published. */
  published: boolean;
  /** Offered for sale (sales status active). */
  active: boolean;
  /** Sellable units now: on hand minus reserved, never below 0. */
  available: number;
  /**
   * Candidate photographs, best first: the variant's own, then the product's.
   * Several are given because only the storefront knows which files exist.
   */
  images: CartLineImage[];
}

export interface CartLineImage {
  storageKey: string;
  altText: string;
  widthPx: number | null;
  heightPx: number | null;
}

interface VariantForSale {
  variantId: string;
  productType: "standard" | "one_of_a_kind";
  pricePaise: number;
  published: boolean;
  active: boolean;
  available: number;
}

/** The most of one variant a cart may hold now. */
export function lineLimit(variant: { productType: string; available: number }): number {
  const cap = variant.productType === "one_of_a_kind" ? 1 : MAX_LINE_QUANTITY;
  return Math.max(0, Math.min(cap, variant.available));
}

export type AddResult =
  | { ok: true; cartId: string; replayed: boolean; createdGuest: boolean }
  | { ok: false; reason: "not_found" | "unavailable" | "sold_out" | "cart_full" }
  | { ok: false; reason: "exceeds_stock"; limit: number; inCart: number };

export type UpdateResult =
  | { ok: true }
  | { ok: false; reason: "not_found" }
  | { ok: false; reason: "exceeds_stock"; limit: number };

export interface CartRepository {
  /** The owner's live cart, or null. */
  findCartId(owner: CartOwner): Promise<string | null>;
  lines(cartId: string): Promise<CartLineRecord[]>;
  add(input: {
    owner: CartOwner;
    /** For a guest whose cart is missing or expired: create one with this token hash. */
    createGuestWith: string | null;
    sku: string;
    quantity: number;
    requestKey: string | null;
    guestTtlMs: number;
  }): Promise<AddResult>;
  update(input: {
    owner: CartOwner;
    itemId: string;
    quantity: number;
    guestTtlMs: number;
  }): Promise<UpdateResult>;
  remove(input: { owner: CartOwner; itemId: string }): Promise<boolean>;
  /** Moves a guest cart into a customer's cart and deletes it. Null when there was nothing to merge. */
  merge(
    guestTokenHash: string,
    customerId: string,
  ): Promise<{ merged: number; skipped: number } | null>;
  deleteExpiredGuestCarts(): Promise<number>;
}

const LINE_COLUMNS = sql`
  ci.id, ci.quantity, ci.unit_price_paise_at_add,
  v.sku, v.color_name, v.shape, v.width_mm, v.length_mm, v.price_paise, v.product_type,
  p.slug AS product_slug, p.name AS product_name,
  (p.status = 'published' AND v.status = 'published') AS published,
  (v.sales_status = 'active') AS active,
  greatest(coalesce(i.on_hand - i.reserved, 0), 0) AS available,
  img.images`;

function toLine(row: Row): CartLineRecord {
  return {
    id: text(row.id),
    quantity: num(row.quantity),
    unitPricePaiseAtAdd: num(row.unit_price_paise_at_add),
    sku: text(row.sku),
    colorName: text(row.color_name),
    shape: text(row.shape),
    widthMm: num(row.width_mm),
    lengthMm: num(row.length_mm),
    pricePaise: num(row.price_paise),
    productType: text(row.product_type) as CartLineRecord["productType"],
    productSlug: text(row.product_slug),
    productName: text(row.product_name),
    published: row.published === true,
    active: row.active === true,
    available: num(row.available),
    images: (Array.isArray(row.images) ? (row.images as Row[]) : []).map((image) => ({
      storageKey: text(image.storageKey),
      altText: text(image.altText),
      widthPx: image.widthPx === null ? null : num(image.widthPx),
      heightPx: image.heightPx === null ? null : num(image.heightPx),
    })),
  };
}

async function lockedCartId(tx: Tx, owner: CartOwner): Promise<string | null> {
  const query =
    owner.kind === "customer"
      ? sql`SELECT id FROM carts WHERE customer_id = ${owner.customerId}::uuid FOR UPDATE`
      : sql`SELECT id FROM carts WHERE guest_token_hash = ${owner.tokenHash} AND expires_at > now() FOR UPDATE`;
  const [row] = (await tx.execute(query)).rows as Row[];
  return row === undefined ? null : text(row.id);
}

async function customerCart(tx: Tx, customerId: string): Promise<string> {
  await tx.execute(
    sql`INSERT INTO carts (customer_id) VALUES (${customerId}::uuid) ON CONFLICT (customer_id) DO NOTHING`,
  );
  const id = await lockedCartId(tx, { kind: "customer", customerId });
  if (id === null) throw new Error("Customer cart was not created");
  return id;
}

async function variantForSale(tx: Tx, where: SQL): Promise<VariantForSale | null> {
  const [row] = (
    await tx.execute(sql`
      SELECT v.id, v.product_type, v.price_paise,
             (p.status = 'published' AND v.status = 'published') AS published,
             (v.sales_status = 'active') AS active,
             greatest(coalesce(i.on_hand - i.reserved, 0), 0) AS available
      FROM product_variants v
      JOIN products p ON p.id = v.product_id
      LEFT JOIN inventory_levels i ON i.variant_id = v.id
      WHERE ${where}`)
  ).rows as Row[];
  return row === undefined
    ? null
    : {
        variantId: text(row.id),
        productType: text(row.product_type) as VariantForSale["productType"],
        pricePaise: num(row.price_paise),
        published: row.published === true,
        active: row.active === true,
        available: num(row.available),
      };
}

async function touchGuest(tx: Tx, owner: CartOwner, cartId: string, ttlMs: number): Promise<void> {
  if (owner.kind === "guest") {
    await tx.execute(
      sql`UPDATE carts SET expires_at = now() + ${ms(ttlMs)} WHERE id = ${cartId}::uuid`,
    );
  }
}

export function createCartRepository(orm: Orm): CartRepository {
  return {
    async findCartId(owner) {
      const query =
        owner.kind === "customer"
          ? sql`SELECT id FROM carts WHERE customer_id = ${owner.customerId}::uuid`
          : sql`SELECT id FROM carts WHERE guest_token_hash = ${owner.tokenHash} AND expires_at > now()`;
      const [row] = (await orm.execute(query)).rows;
      return row === undefined ? null : text(row.id);
    },

    async lines(cartId) {
      const { rows } = await orm.execute(sql`
        SELECT ${LINE_COLUMNS}
        FROM cart_items ci
        JOIN product_variants v ON v.id = ci.variant_id
        JOIN products p ON p.id = v.product_id
        LEFT JOIN inventory_levels i ON i.variant_id = v.id
        LEFT JOIN LATERAL (
          SELECT coalesce(
                   json_agg(
                     json_build_object(
                       'storageKey', m.storage_key, 'altText', m.alt_text,
                       'widthPx', m.width_px, 'heightPx', m.height_px
                     )
                     ORDER BY m.own DESC, m.position, m.id
                   ),
                   '[]'::json
                 ) AS images
          FROM (
            SELECT pm.storage_key, pm.alt_text, pm.width_px, pm.height_px, pm.position, pm.id,
                   (pm.variant_id IS NOT NULL) AS own
            FROM product_media pm
            WHERE pm.product_id = p.id AND pm.media_type = 'image'
              AND (pm.variant_id IS NULL OR pm.variant_id = v.id)
            ORDER BY (pm.variant_id IS NOT NULL) DESC, pm.position, pm.id
            LIMIT ${MAX_LINE_IMAGES}
          ) m
        ) img ON true
        WHERE ci.cart_id = ${cartId}::uuid
        ORDER BY ci.created_at, ci.id`);
      return rows.map(toLine);
    },

    add({ owner, createGuestWith, sku, quantity, requestKey, guestTtlMs }) {
      return orm.transaction(async (tx): Promise<AddResult> => {
        const variant = await variantForSale(tx, sql`v.sku = ${sku}`);
        if (!variant?.published) return { ok: false, reason: "not_found" };
        if (!variant.active) return { ok: false, reason: "unavailable" };
        if (variant.available <= 0) return { ok: false, reason: "sold_out" };

        let cartId: string | null;
        let effectiveOwner = owner;
        let createdGuest = false;
        if (owner.kind === "customer") cartId = await customerCart(tx, owner.customerId);
        else {
          cartId = await lockedCartId(tx, owner);
          if (cartId === null && createGuestWith !== null) {
            const [created] = (
              await tx.execute(sql`
                INSERT INTO carts (guest_token_hash, expires_at)
                VALUES (${createGuestWith}, now() + ${ms(guestTtlMs)}) RETURNING id`)
            ).rows as Row[];
            cartId = created === undefined ? null : text(created.id);
            effectiveOwner = { kind: "guest", tokenHash: createGuestWith };
            createdGuest = true;
          }
        }
        if (cartId === null) throw new Error("No cart to add to");

        const [existing] = (
          await tx.execute(sql`
            SELECT quantity, last_request_key FROM cart_items
            WHERE cart_id = ${cartId}::uuid AND variant_id = ${variant.variantId}::uuid`)
        ).rows as Row[];
        if (
          existing !== undefined &&
          requestKey !== null &&
          existing.last_request_key === requestKey
        ) {
          return { ok: true, cartId, replayed: true, createdGuest };
        }
        const inCart = existing === undefined ? 0 : num(existing.quantity);
        const limit = lineLimit(variant);
        if (inCart + quantity > limit) return { ok: false, reason: "exceeds_stock", limit, inCart };
        if (existing === undefined) {
          const [count] = (
            await tx.execute(
              sql`SELECT count(*)::int AS lines FROM cart_items WHERE cart_id = ${cartId}::uuid`,
            )
          ).rows as Row[];
          if (num(count?.lines ?? 0) >= MAX_LINES) return { ok: false, reason: "cart_full" };
        }

        await tx.execute(sql`
          INSERT INTO cart_items (cart_id, variant_id, quantity, unit_price_paise_at_add, last_request_key)
          VALUES (${cartId}::uuid, ${variant.variantId}::uuid, ${inCart + quantity}, ${variant.pricePaise}, ${requestKey})
          ON CONFLICT (cart_id, variant_id) DO UPDATE SET
            quantity = EXCLUDED.quantity,
            unit_price_paise_at_add = EXCLUDED.unit_price_paise_at_add,
            last_request_key = EXCLUDED.last_request_key`);
        await touchGuest(tx, effectiveOwner, cartId, guestTtlMs);
        return { ok: true, cartId, replayed: false, createdGuest };
      });
    },

    update({ owner, itemId, quantity, guestTtlMs }) {
      return orm.transaction(async (tx): Promise<UpdateResult> => {
        const cartId = await lockedCartId(tx, owner);
        if (cartId === null) return { ok: false, reason: "not_found" };
        const [line] = (
          await tx.execute(sql`
            SELECT ci.quantity, ci.variant_id FROM cart_items ci
            WHERE ci.id = ${itemId}::uuid AND ci.cart_id = ${cartId}::uuid`)
        ).rows as Row[];
        if (line === undefined) return { ok: false, reason: "not_found" };
        const variant = await variantForSale(tx, sql`v.id = ${text(line.variant_id)}::uuid`);
        if (variant === null) return { ok: false, reason: "not_found" };
        const limit = variant.published && variant.active ? lineLimit(variant) : 0;
        // Lowering a quantity is always allowed; raising it must fit what can be sold now.
        if (quantity > num(line.quantity) && quantity > limit)
          return { ok: false, reason: "exceeds_stock", limit };
        await tx.execute(sql`
          UPDATE cart_items SET quantity = ${quantity}, unit_price_paise_at_add = ${variant.pricePaise}
          WHERE id = ${itemId}::uuid`);
        await touchGuest(tx, owner, cartId, guestTtlMs);
        return { ok: true };
      });
    },

    remove({ owner, itemId }) {
      return orm.transaction(async (tx) => {
        const cartId = await lockedCartId(tx, owner);
        if (cartId === null) return false;
        const result = await tx.execute(
          sql`DELETE FROM cart_items WHERE id = ${itemId}::uuid AND cart_id = ${cartId}::uuid`,
        );
        return (result.rowCount ?? 0) > 0;
      });
    },

    merge(guestTokenHash, customerId) {
      return orm.transaction(async (tx) => {
        // Lock order is always guest cart, then customer cart: no deadlock between merges.
        const guestId = await lockedCartId(tx, { kind: "guest", tokenHash: guestTokenHash });
        if (guestId === null) return null;
        const targetId = await customerCart(tx, customerId);
        const { rows } = await tx.execute(sql`
          SELECT g.variant_id, g.quantity, g.unit_price_paise_at_add,
                 v.product_type, (p.status = 'published' AND v.status = 'published') AS published,
                 (v.sales_status = 'active') AS active,
                 greatest(coalesce(i.on_hand - i.reserved, 0), 0) AS available,
                 c.quantity AS existing
          FROM cart_items g
          JOIN product_variants v ON v.id = g.variant_id
          JOIN products p ON p.id = v.product_id
          LEFT JOIN inventory_levels i ON i.variant_id = v.id
          LEFT JOIN cart_items c ON c.cart_id = ${targetId}::uuid AND c.variant_id = g.variant_id
          WHERE g.cart_id = ${guestId}::uuid
          ORDER BY g.created_at, g.id`);
        const [count] = (
          await tx.execute(
            sql`SELECT count(*)::int AS lines FROM cart_items WHERE cart_id = ${targetId}::uuid`,
          )
        ).rows as Row[];
        let lines = num(count?.lines ?? 0);
        let merged = 0;
        let skipped = 0;
        for (const row of rows) {
          const sellable = row.published === true && row.active === true;
          const limit = sellable
            ? lineLimit({ productType: text(row.product_type), available: num(row.available) })
            : 0;
          const existing = row.existing === null ? null : num(row.existing);
          // Quantities add up, capped at what can be sold now; never more than either side asked for in total.
          const target = Math.min((existing ?? 0) + num(row.quantity), limit);
          if (target <= (existing ?? 0) || (existing === null && lines >= MAX_LINES)) {
            skipped += 1;
            continue;
          }
          await tx.execute(sql`
            INSERT INTO cart_items (cart_id, variant_id, quantity, unit_price_paise_at_add)
            VALUES (${targetId}::uuid, ${text(row.variant_id)}::uuid, ${target}, ${num(row.unit_price_paise_at_add)})
            ON CONFLICT (cart_id, variant_id) DO UPDATE SET quantity = EXCLUDED.quantity`);
          if (existing === null) lines += 1;
          merged += 1;
        }
        // The guest cart goes in the same transaction, so a repeated merge finds nothing to add.
        await tx.execute(sql`DELETE FROM carts WHERE id = ${guestId}::uuid`);
        return { merged, skipped };
      });
    },

    async deleteExpiredGuestCarts() {
      const result = await orm.execute(sql`DELETE FROM carts WHERE expires_at <= now()`);
      return result.rowCount ?? 0;
    },
  };
}
