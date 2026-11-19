import { sql } from "drizzle-orm";
import { check, foreignKey, integer, pgTable, uuid } from "drizzle-orm/pg-core";

import { timestamps } from "./columns.ts";
import { productType } from "./enums.ts";
import { productVariants } from "./products.ts";

/**
 * Current stock of one variant. Kept apart from `product_variants` so that
 * frequent stock updates never rewrite or lock catalogue rows.
 *
 * `reserved` exists for the future checkout phase and is always 0 today.
 * Sellable quantity is `on_hand - reserved`. A variant with no row here is
 * treated as out of stock.
 */
export const inventoryLevels = pgTable(
  "inventory_levels",
  {
    variantId: uuid("variant_id").primaryKey(),
    productType: productType("product_type").notNull(),
    onHand: integer("on_hand").notNull().default(0),
    reserved: integer("reserved").notNull().default(0),
    ...timestamps(),
  },
  (t) => [
    foreignKey({
      name: "inventory_levels_variant_fk",
      columns: [t.variantId, t.productType],
      foreignColumns: [productVariants.id, productVariants.productType],
    })
      .onUpdate("cascade")
      .onDelete("cascade"),
    check("inventory_levels_on_hand_nonnegative", sql`${t.onHand} >= 0`),
    check("inventory_levels_reserved_nonnegative", sql`${t.reserved} >= 0`),
    check("inventory_levels_reserved_within_on_hand", sql`${t.reserved} <= ${t.onHand}`),
    check(
      "inventory_levels_one_of_a_kind_single_unit",
      sql`${t.productType} <> 'one_of_a_kind' OR ${t.onHand} <= 1`,
    ),
  ],
);
