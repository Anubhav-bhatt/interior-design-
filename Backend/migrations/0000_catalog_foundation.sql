CREATE TYPE "public"."color_family" AS ENUM('ivory', 'beige', 'grey', 'brown', 'black', 'blue', 'green', 'red', 'pink', 'orange', 'yellow', 'purple', 'multicolour');--> statement-breakpoint
CREATE TYPE "public"."construction" AS ENUM('hand_knotted', 'hand_tufted', 'hand_woven', 'hand_loomed', 'flat_weave', 'machine_made');--> statement-breakpoint
CREATE TYPE "public"."media_type" AS ENUM('image', 'video');--> statement-breakpoint
CREATE TYPE "public"."product_type" AS ENUM('standard', 'one_of_a_kind');--> statement-breakpoint
CREATE TYPE "public"."publication_status" AS ENUM('draft', 'published', 'archived');--> statement-breakpoint
CREATE TYPE "public"."sales_status" AS ENUM('active', 'paused', 'discontinued');--> statement-breakpoint
CREATE TYPE "public"."variant_shape" AS ENUM('rectangle', 'square', 'round', 'oval', 'runner', 'irregular');--> statement-breakpoint
CREATE TABLE "collections" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"status" "publication_status" DEFAULT 'draft' NOT NULL,
	"published_at" timestamp (3) with time zone,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "collections_slug_unique" UNIQUE("slug"),
	CONSTRAINT "collections_slug_format" CHECK ("collections"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("collections"."slug") <= 120),
	CONSTRAINT "collections_name_length" CHECK (char_length("collections"."name") BETWEEN 1 AND 200),
	CONSTRAINT "collections_description_length" CHECK (char_length("collections"."description") <= 5000),
	CONSTRAINT "collections_published_has_timestamp" CHECK ("collections"."status" <> 'published' OR "collections"."published_at" IS NOT NULL),
	CONSTRAINT "collections_position_nonnegative" CHECK ("collections"."position" >= 0),
	CONSTRAINT "collections_updated_not_before_created" CHECK ("collections"."updated_at" >= "collections"."created_at")
);
--> statement-breakpoint
CREATE TABLE "product_collections" (
	"product_id" uuid NOT NULL,
	"collection_id" uuid NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_collections_pk" PRIMARY KEY("product_id","collection_id"),
	CONSTRAINT "product_collections_position_nonnegative" CHECK ("product_collections"."position" >= 0)
);
--> statement-breakpoint
CREATE TABLE "inventory_levels" (
	"variant_id" uuid PRIMARY KEY NOT NULL,
	"product_type" "product_type" NOT NULL,
	"on_hand" integer DEFAULT 0 NOT NULL,
	"reserved" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_levels_on_hand_nonnegative" CHECK ("inventory_levels"."on_hand" >= 0),
	CONSTRAINT "inventory_levels_reserved_nonnegative" CHECK ("inventory_levels"."reserved" >= 0),
	CONSTRAINT "inventory_levels_reserved_within_on_hand" CHECK ("inventory_levels"."reserved" <= "inventory_levels"."on_hand"),
	CONSTRAINT "inventory_levels_one_of_a_kind_single_unit" CHECK ("inventory_levels"."product_type" <> 'one_of_a_kind' OR "inventory_levels"."on_hand" <= 1)
);
--> statement-breakpoint
CREATE TABLE "product_materials" (
	"product_id" uuid NOT NULL,
	"material_id" uuid NOT NULL,
	"percentage" smallint,
	"position" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "product_materials_pk" PRIMARY KEY("product_id","material_id"),
	CONSTRAINT "product_materials_percentage_range" CHECK ("product_materials"."percentage" IS NULL OR "product_materials"."percentage" BETWEEN 1 AND 100),
	CONSTRAINT "product_materials_position_nonnegative" CHECK ("product_materials"."position" >= 0)
);
--> statement-breakpoint
CREATE TABLE "product_media" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"product_id" uuid NOT NULL,
	"variant_id" uuid,
	"media_type" "media_type" NOT NULL,
	"storage_key" text NOT NULL,
	"alt_text" text NOT NULL,
	"width_px" integer,
	"height_px" integer,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_media_storage_key_format" CHECK ("product_media"."storage_key" ~ '^[a-z0-9]+([/_.-][a-z0-9]+)*$' AND char_length("product_media"."storage_key") <= 512),
	CONSTRAINT "product_media_alt_text_length" CHECK (char_length("product_media"."alt_text") BETWEEN 1 AND 300),
	CONSTRAINT "product_media_dimensions_valid" CHECK (num_nulls("product_media"."width_px", "product_media"."height_px") <> 1 AND ("product_media"."width_px" IS NULL OR "product_media"."width_px" > 0) AND ("product_media"."height_px" IS NULL OR "product_media"."height_px" > 0)),
	CONSTRAINT "product_media_position_nonnegative" CHECK ("product_media"."position" >= 0)
);
--> statement-breakpoint
CREATE TABLE "product_variants" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"product_id" uuid NOT NULL,
	"product_type" "product_type" NOT NULL,
	"sku" text NOT NULL,
	"status" "publication_status" DEFAULT 'draft' NOT NULL,
	"sales_status" "sales_status" DEFAULT 'active' NOT NULL,
	"color_name" text NOT NULL,
	"color_family" "color_family" NOT NULL,
	"color_hex" text,
	"shape" "variant_shape" NOT NULL,
	"width_mm" integer NOT NULL,
	"length_mm" integer NOT NULL,
	"price_paise" bigint NOT NULL,
	"currency" char(3) DEFAULT 'INR' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_variants_sku_unique" UNIQUE("sku"),
	CONSTRAINT "product_variants_id_product_type_unique" UNIQUE("id","product_type"),
	CONSTRAINT "product_variants_id_product_unique" UNIQUE("id","product_id"),
	CONSTRAINT "product_variants_definition_unique" UNIQUE("product_id","color_name","shape","width_mm","length_mm"),
	CONSTRAINT "product_variants_sku_format" CHECK ("product_variants"."sku" ~ '^[A-Z0-9]+(-[A-Z0-9]+)*$' AND char_length("product_variants"."sku") <= 64),
	CONSTRAINT "product_variants_color_name_length" CHECK (char_length("product_variants"."color_name") BETWEEN 1 AND 80),
	CONSTRAINT "product_variants_color_hex_format" CHECK ("product_variants"."color_hex" IS NULL OR "product_variants"."color_hex" ~ '^#[0-9a-f]{6}$'),
	CONSTRAINT "product_variants_dimensions_positive" CHECK ("product_variants"."width_mm" BETWEEN 1 AND 30000 AND "product_variants"."length_mm" BETWEEN 1 AND 30000),
	CONSTRAINT "product_variants_equal_sides" CHECK ("product_variants"."shape" NOT IN ('square', 'round') OR "product_variants"."width_mm" = "product_variants"."length_mm"),
	CONSTRAINT "product_variants_price_nonnegative" CHECK ("product_variants"."price_paise" >= 0),
	CONSTRAINT "product_variants_currency_inr" CHECK ("product_variants"."currency" = 'INR'),
	CONSTRAINT "product_variants_position_nonnegative" CHECK ("product_variants"."position" >= 0),
	CONSTRAINT "product_variants_updated_not_before_created" CHECK ("product_variants"."updated_at" >= "product_variants"."created_at")
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"product_type" "product_type" NOT NULL,
	"status" "publication_status" DEFAULT 'draft' NOT NULL,
	"published_at" timestamp (3) with time zone,
	"category_id" uuid,
	"construction" "construction",
	"pile_height_mm" integer,
	"thickness_mm" integer,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "products_slug_unique" UNIQUE("slug"),
	CONSTRAINT "products_id_product_type_unique" UNIQUE("id","product_type"),
	CONSTRAINT "products_slug_format" CHECK ("products"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("products"."slug") <= 120),
	CONSTRAINT "products_name_length" CHECK (char_length("products"."name") BETWEEN 1 AND 200),
	CONSTRAINT "products_description_length" CHECK (char_length("products"."description") <= 20000),
	CONSTRAINT "products_published_has_timestamp" CHECK ("products"."status" <> 'published' OR "products"."published_at" IS NOT NULL),
	CONSTRAINT "products_pile_height_range" CHECK ("products"."pile_height_mm" IS NULL OR "products"."pile_height_mm" BETWEEN 0 AND 200),
	CONSTRAINT "products_thickness_range" CHECK ("products"."thickness_mm" IS NULL OR "products"."thickness_mm" BETWEEN 1 AND 200),
	CONSTRAINT "products_updated_not_before_created" CHECK ("products"."updated_at" >= "products"."created_at")
);
--> statement-breakpoint
CREATE TABLE "categories" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"parent_id" uuid,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "categories_slug_unique" UNIQUE("slug"),
	CONSTRAINT "categories_slug_format" CHECK ("categories"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("categories"."slug") <= 120),
	CONSTRAINT "categories_name_length" CHECK (char_length("categories"."name") BETWEEN 1 AND 120),
	CONSTRAINT "categories_not_own_parent" CHECK ("categories"."parent_id" IS NULL OR "categories"."parent_id" <> "categories"."id"),
	CONSTRAINT "categories_position_nonnegative" CHECK ("categories"."position" >= 0)
);
--> statement-breakpoint
CREATE TABLE "materials" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "materials_slug_unique" UNIQUE("slug"),
	CONSTRAINT "materials_slug_format" CHECK ("materials"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("materials"."slug") <= 60),
	CONSTRAINT "materials_name_length" CHECK (char_length("materials"."name") BETWEEN 1 AND 80)
);
--> statement-breakpoint
ALTER TABLE "product_collections" ADD CONSTRAINT "product_collections_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_collections" ADD CONSTRAINT "product_collections_collection_id_collections_id_fk" FOREIGN KEY ("collection_id") REFERENCES "public"."collections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_levels" ADD CONSTRAINT "inventory_levels_variant_fk" FOREIGN KEY ("variant_id","product_type") REFERENCES "public"."product_variants"("id","product_type") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "product_materials" ADD CONSTRAINT "product_materials_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_materials" ADD CONSTRAINT "product_materials_material_id_materials_id_fk" FOREIGN KEY ("material_id") REFERENCES "public"."materials"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_media" ADD CONSTRAINT "product_media_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_media" ADD CONSTRAINT "product_media_variant_fk" FOREIGN KEY ("variant_id","product_id") REFERENCES "public"."product_variants"("id","product_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_product_fk" FOREIGN KEY ("product_id","product_type") REFERENCES "public"."products"("id","product_type") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_categories_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_collections_collection_order_idx" ON "product_collections" USING btree ("collection_id","position","product_id");--> statement-breakpoint
CREATE INDEX "product_media_product_order_idx" ON "product_media" USING btree ("product_id","position","id");--> statement-breakpoint
CREATE UNIQUE INDEX "product_variants_one_of_a_kind_single_idx" ON "product_variants" USING btree ("product_id") WHERE "product_variants"."product_type" = 'one_of_a_kind';--> statement-breakpoint
CREATE INDEX "products_published_listing_idx" ON "products" USING btree ("published_at","id") WHERE "products"."status" = 'published';