import { customType, index, pgTable, uuid } from "drizzle-orm/pg-core";

import { timestamptz } from "./columns.ts";
import { products } from "./products.ts";

const tsvector = customType<{ data: string }>({
  dataType: () => "tsvector",
});

/**
 * The full-text search document of each product: derived data, never written
 * by application code.
 *
 * PostgreSQL maintains it with statement-level triggers on every table that
 * contributes text (see migration 0004). It holds only text a customer may
 * already see: names of published variants' colours and SKUs, published
 * collections, the category path, materials, construction and the description.
 * Whether a product itself is public is still decided at query time, from
 * `products`, so a document never makes a draft product visible.
 *
 * Weights: A = name and SKUs; B = materials, construction, category,
 * collections; C = colours and shapes; D = description.
 */
export const productSearch = pgTable(
  "product_search",
  {
    productId: uuid("product_id")
      .primaryKey()
      .references(() => products.id, { onDelete: "cascade" }),
    document: tsvector("document").notNull(),
    refreshedAt: timestamptz("refreshed_at").notNull().defaultNow(),
  },
  (t) => [index("product_search_document_idx").using("gin", t.document)],
);
