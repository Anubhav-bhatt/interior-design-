import { sql } from "drizzle-orm";
import {
  bigint,
  char,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { id, SLUG_PATTERN, timestamps, timestamptz } from "./columns.ts";
import {
  colorFamily,
  construction,
  mediaType,
  productType,
  publicationStatus,
  salesStatus,
  variantShape,
} from "./enums.ts";
import { categories, materials } from "./taxonomy.ts";

/**
 * A rug design as presented to customers. Everything that can be bought is a
 * row in `product_variants`; a product on its own has no price or stock.
 */
export const products = pgTable(
  "products",
  {
    id: id(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    productType: productType("product_type").notNull(),
    status: publicationStatus("status").notNull().default("draft"),
    /** Set when first published; drives the default listing order. */
    publishedAt: timestamptz("published_at"),
    categoryId: uuid("category_id").references(() => categories.id, { onDelete: "restrict" }),
    // Specifications are nullable: a value is stored only once it has been verified.
    construction: construction("construction"),
    pileHeightMm: integer("pile_height_mm"),
    thicknessMm: integer("thickness_mm"),
    ...timestamps(),
  },
  (t) => [
    unique("products_slug_unique").on(t.slug),
    // Target of the composite foreign key that copies `product_type` onto variants.
    unique("products_id_product_type_unique").on(t.id, t.productType),
    check(
      "products_slug_format",
      sql`${t.slug} ~ ${sql.raw(`'${SLUG_PATTERN}'`)} AND char_length(${t.slug}) <= 120`,
    ),
    check("products_name_length", sql`char_length(${t.name}) BETWEEN 1 AND 200`),
    check("products_description_length", sql`char_length(${t.description}) <= 20000`),
    check(
      "products_published_has_timestamp",
      sql`${t.status} <> 'published' OR ${t.publishedAt} IS NOT NULL`,
    ),
    check(
      "products_pile_height_range",
      sql`${t.pileHeightMm} IS NULL OR ${t.pileHeightMm} BETWEEN 0 AND 200`,
    ),
    check(
      "products_thickness_range",
      sql`${t.thicknessMm} IS NULL OR ${t.thicknessMm} BETWEEN 1 AND 200`,
    ),
    check("products_updated_not_before_created", sql`${t.updatedAt} >= ${t.createdAt}`),
    // Serves the public listing (newest published first, keyset-paginated) by a
    // backward scan. Plain ascending keys match `ORDER BY published_at DESC, id DESC`
    // exactly; a `DESC NULLS LAST` index would not.
    index("products_published_listing_idx")
      .on(t.publishedAt, t.id)
      .where(sql`${t.status} = 'published'`),
  ],
);

/**
 * A purchasable size/colour of a product, identified publicly by its SKU.
 *
 * `product_type` is copied from the parent through a composite foreign key so
 * that "a one-of-a-kind product has exactly one variant" can be a plain unique
 * index, enforced by PostgreSQL even under concurrent writes.
 */
export const productVariants = pgTable(
  "product_variants",
  {
    id: id(),
    productId: uuid("product_id").notNull(),
    productType: productType("product_type").notNull(),
    sku: text("sku").notNull(),
    status: publicationStatus("status").notNull().default("draft"),
    salesStatus: salesStatus("sales_status").notNull().default("active"),
    colorName: text("color_name").notNull(),
    colorFamily: colorFamily("color_family").notNull(),
    colorHex: text("color_hex"),
    shape: variantShape("shape").notNull(),
    widthMm: integer("width_mm").notNull(),
    lengthMm: integer("length_mm").notNull(),
    /** Integer paise (1 INR = 100 paise). `bigint` so no price can overflow. */
    pricePaise: bigint("price_paise", { mode: "number" }).notNull(),
    currency: char("currency", { length: 3 }).notNull().default("INR"),
    position: integer("position").notNull().default(0),
    ...timestamps(),
  },
  (t) => [
    foreignKey({
      name: "product_variants_product_fk",
      columns: [t.productId, t.productType],
      foreignColumns: [products.id, products.productType],
    })
      .onUpdate("cascade")
      // Variants carry SKUs, prices and stock, so they are never removed by cascade.
      .onDelete("restrict"),
    unique("product_variants_sku_unique").on(t.sku),
    // Targets of composite foreign keys from inventory_levels and product_media.
    unique("product_variants_id_product_type_unique").on(t.id, t.productType),
    unique("product_variants_id_product_unique").on(t.id, t.productId),
    // No two variants of a product describe the same thing. Also serves lookups by product.
    unique("product_variants_definition_unique").on(
      t.productId,
      t.colorName,
      t.shape,
      t.widthMm,
      t.lengthMm,
    ),
    uniqueIndex("product_variants_one_of_a_kind_single_idx")
      .on(t.productId)
      .where(sql`${t.productType} = 'one_of_a_kind'`),
    check(
      "product_variants_sku_format",
      sql`${t.sku} ~ '^[A-Z0-9]+(-[A-Z0-9]+)*$' AND char_length(${t.sku}) <= 64`,
    ),
    check("product_variants_color_name_length", sql`char_length(${t.colorName}) BETWEEN 1 AND 80`),
    check(
      "product_variants_color_hex_format",
      sql`${t.colorHex} IS NULL OR ${t.colorHex} ~ '^#[0-9a-f]{6}$'`,
    ),
    check(
      "product_variants_dimensions_positive",
      sql`${t.widthMm} BETWEEN 1 AND 30000 AND ${t.lengthMm} BETWEEN 1 AND 30000`,
    ),
    check(
      "product_variants_equal_sides",
      sql`${t.shape} NOT IN ('square', 'round') OR ${t.widthMm} = ${t.lengthMm}`,
    ),
    check("product_variants_price_nonnegative", sql`${t.pricePaise} >= 0`),
    check("product_variants_currency_inr", sql`${t.currency} = 'INR'`),
    check("product_variants_position_nonnegative", sql`${t.position} >= 0`),
    check("product_variants_updated_not_before_created", sql`${t.updatedAt} >= ${t.createdAt}`),
  ],
);

/** Fibre composition of a product, for example 80% wool and 20% silk. */
export const productMaterials = pgTable(
  "product_materials",
  {
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    materialId: uuid("material_id")
      .notNull()
      .references(() => materials.id, { onDelete: "restrict" }),
    /** Share of the composition; null when only the fibre itself is verified. */
    percentage: smallint("percentage"),
    position: smallint("position").notNull().default(0),
  },
  (t) => [
    primaryKey({ name: "product_materials_pk", columns: [t.productId, t.materialId] }),
    check(
      "product_materials_percentage_range",
      sql`${t.percentage} IS NULL OR ${t.percentage} BETWEEN 1 AND 100`,
    ),
    check("product_materials_position_nonnegative", sql`${t.position} >= 0`),
  ],
);

/**
 * Metadata for an image or video held in object storage. Only the storage key
 * is recorded; the files themselves never enter PostgreSQL.
 */
export const productMedia = pgTable(
  "product_media",
  {
    id: id(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    /** Set when the media shows one specific variant, for example a colourway. */
    variantId: uuid("variant_id"),
    mediaType: mediaType("media_type").notNull(),
    storageKey: text("storage_key").notNull(),
    altText: text("alt_text").notNull(),
    widthPx: integer("width_px"),
    heightPx: integer("height_px"),
    position: integer("position").notNull().default(0),
    ...timestamps(),
  },
  (t) => [
    // Composite, so a media row can only point at a variant of its own product.
    foreignKey({
      name: "product_media_variant_fk",
      columns: [t.variantId, t.productId],
      foreignColumns: [productVariants.id, productVariants.productId],
    }).onDelete("cascade"),
    check(
      "product_media_storage_key_format",
      sql`${t.storageKey} ~ '^[a-z0-9]+([/_.-][a-z0-9]+)*$' AND char_length(${t.storageKey}) <= 512`,
    ),
    check("product_media_alt_text_length", sql`char_length(${t.altText}) BETWEEN 1 AND 300`),
    check(
      "product_media_dimensions_valid",
      // Both or neither. Written so a single NULL cannot make the check evaluate to NULL (which passes).
      sql`num_nulls(${t.widthPx}, ${t.heightPx}) <> 1 AND (${t.widthPx} IS NULL OR ${t.widthPx} > 0) AND (${t.heightPx} IS NULL OR ${t.heightPx} > 0)`,
    ),
    check("product_media_position_nonnegative", sql`${t.position} >= 0`),
    // Serves "media of a product in display order" and "first image of a product".
    index("product_media_product_order_idx").on(t.productId, t.position, t.id),
  ],
);
