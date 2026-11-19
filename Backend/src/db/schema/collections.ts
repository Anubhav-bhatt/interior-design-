import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import { id, SLUG_PATTERN, timestamps, timestamptz } from "./columns.ts";
import { publicationStatus } from "./enums.ts";
import { products } from "./products.ts";

/** A curated, merchandised grouping. A product may appear in many collections. */
export const collections = pgTable(
  "collections",
  {
    id: id(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    status: publicationStatus("status").notNull().default("draft"),
    publishedAt: timestamptz("published_at"),
    position: integer("position").notNull().default(0),
    ...timestamps(),
  },
  (t) => [
    unique("collections_slug_unique").on(t.slug),
    check(
      "collections_slug_format",
      sql`${t.slug} ~ ${sql.raw(`'${SLUG_PATTERN}'`)} AND char_length(${t.slug}) <= 120`,
    ),
    check("collections_name_length", sql`char_length(${t.name}) BETWEEN 1 AND 200`),
    check("collections_description_length", sql`char_length(${t.description}) <= 5000`),
    check(
      "collections_published_has_timestamp",
      sql`${t.status} <> 'published' OR ${t.publishedAt} IS NOT NULL`,
    ),
    check("collections_position_nonnegative", sql`${t.position} >= 0`),
    check("collections_updated_not_before_created", sql`${t.updatedAt} >= ${t.createdAt}`),
  ],
);

export const productCollections = pgTable(
  "product_collections",
  {
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    collectionId: uuid("collection_id")
      .notNull()
      .references(() => collections.id, { onDelete: "cascade" }),
    /** Order of the product within this collection. */
    position: integer("position").notNull().default(0),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
  },
  (t) => [
    // One row per pair, and the lookup "collections of a product".
    primaryKey({ name: "product_collections_pk", columns: [t.productId, t.collectionId] }),
    check("product_collections_position_nonnegative", sql`${t.position} >= 0`),
    // Serves "products of a collection in display order", keyset-paginated.
    index("product_collections_collection_order_idx").on(t.collectionId, t.position, t.productId),
  ],
);
