import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { Orm } from "../../src/db/database.ts";
import {
  categories,
  collections,
  inventoryLevels,
  productCollections,
  productMedia,
  products,
  productVariants,
} from "../../src/db/schema/index.ts";
import { openTestDatabase, violation, type TestDatabase } from "../support/integration.ts";

const UNIQUE = "23505";
const CHECK = "23514";
const FOREIGN_KEY = "23503";
const INVALID_ENUM = "22P02";

describe("catalogue schema integrity (enforced by PostgreSQL)", () => {
  let db: TestDatabase;
  let orm: Orm;
  let counter = 0;

  function first<T>(rows: T[]): T {
    const [row] = rows;
    if (row === undefined) throw new Error("Expected the statement to return a row");
    return row;
  }

  /** A valid product; each test overrides only the field under test. */
  async function addProduct(overrides: Partial<typeof products.$inferInsert> = {}) {
    counter += 1;
    return first(
      await orm
        .insert(products)
        .values({
          slug: `product-${counter}`,
          name: `Product ${counter}`,
          productType: "standard",
          ...overrides,
        })
        .returning(),
    );
  }

  function variantValues(
    product: { id: string; productType: "standard" | "one_of_a_kind" },
    overrides: Partial<typeof productVariants.$inferInsert> = {},
  ): typeof productVariants.$inferInsert {
    counter += 1;
    return {
      productId: product.id,
      productType: product.productType,
      sku: `SKU-${counter}`,
      colorName: `Colour ${counter}`,
      colorFamily: "grey",
      shape: "rectangle",
      widthMm: 1600,
      lengthMm: 2300,
      pricePaise: 100_000,
      ...overrides,
    };
  }

  async function addVariant(
    product: { id: string; productType: "standard" | "one_of_a_kind" },
    overrides: Partial<typeof productVariants.$inferInsert> = {},
  ) {
    return first(
      await orm.insert(productVariants).values(variantValues(product, overrides)).returning(),
    );
  }

  async function addCollection(overrides: Partial<typeof collections.$inferInsert> = {}) {
    counter += 1;
    return first(
      await orm
        .insert(collections)
        .values({ slug: `collection-${counter}`, name: `Collection ${counter}`, ...overrides })
        .returning(),
    );
  }

  beforeAll(async () => {
    db = await openTestDatabase("schema");
    orm = db.database.orm;
  });

  afterAll(async () => {
    await db.close();
  });

  describe("identity", () => {
    it("rejects a duplicate product slug", async () => {
      await addProduct({ slug: "same-slug" });

      expect(await violation(addProduct({ slug: "same-slug" }))).toEqual({
        code: UNIQUE,
        constraint: "products_slug_unique",
      });
    });

    it("rejects a duplicate SKU, even across products", async () => {
      await addVariant(await addProduct(), { sku: "SAME-SKU" });

      expect(await violation(addVariant(await addProduct(), { sku: "SAME-SKU" }))).toEqual({
        code: UNIQUE,
        constraint: "product_variants_sku_unique",
      });
    });

    it("rejects two variants of one product with the same colour, shape and size", async () => {
      const product = await addProduct();
      await addVariant(product, { colorName: "Moss" });

      expect(await violation(addVariant(product, { colorName: "Moss" }))).toEqual({
        code: UNIQUE,
        constraint: "product_variants_definition_unique",
      });
    });

    it("rejects malformed slugs, SKUs and storage keys", async () => {
      const product = await addProduct();

      expect(await violation(addProduct({ slug: "Not A Slug" }))).toEqual({
        code: CHECK,
        constraint: "products_slug_format",
      });
      expect(await violation(addVariant(product, { sku: "lower-case" }))).toEqual({
        code: CHECK,
        constraint: "product_variants_sku_format",
      });
      for (const storageKey of ["../secrets.txt", "https://example.com/a.jpg", "/absolute.jpg"]) {
        expect(
          await violation(
            orm
              .insert(productMedia)
              .values({ productId: product.id, mediaType: "image", storageKey, altText: "x" }),
          ),
        ).toEqual({ code: CHECK, constraint: "product_media_storage_key_format" });
      }
    });

    it("generates time-ordered UUIDv7 identifiers", async () => {
      const earlier = await addProduct();
      const later = await addProduct();

      expect(earlier.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
      expect(later.id > earlier.id).toBe(true);
    });
  });

  describe("foreign keys", () => {
    it("rejects a variant whose product does not exist", async () => {
      const missing = {
        id: "00000000-0000-7000-8000-000000000000",
        productType: "standard",
      } as const;

      expect(await violation(addVariant(missing))).toEqual({
        code: FOREIGN_KEY,
        constraint: "product_variants_product_fk",
      });
    });

    it("rejects a variant whose product type disagrees with its product", async () => {
      const product = await addProduct({ productType: "standard" });

      expect(await violation(addVariant({ id: product.id, productType: "one_of_a_kind" }))).toEqual(
        { code: FOREIGN_KEY, constraint: "product_variants_product_fk" },
      );
    });

    it("rejects a product in a category that does not exist", async () => {
      expect(
        await violation(addProduct({ categoryId: "00000000-0000-7000-8000-000000000000" })),
      ).toEqual({ code: FOREIGN_KEY, constraint: "products_category_id_categories_id_fk" });
    });

    it("rejects media that points at a variant of a different product", async () => {
      const product = await addProduct();
      const otherVariant = await addVariant(await addProduct());

      expect(
        await violation(
          orm.insert(productMedia).values({
            productId: product.id,
            variantId: otherVariant.id,
            mediaType: "image",
            storageKey: "synthetic/a.jpg",
            altText: "x",
          }),
        ),
      ).toEqual({ code: FOREIGN_KEY, constraint: "product_media_variant_fk" });
    });

    it("refuses to delete a product that still has variants", async () => {
      const product = await addProduct();
      await addVariant(product);

      const result = await violation(orm.delete(products).where(eq(products.id, product.id)));

      // PostgreSQL reports ON DELETE RESTRICT as 23001 (restrict_violation).
      expect(["23001", FOREIGN_KEY]).toContain(result.code);
      expect(result.constraint).toBe("product_variants_product_fk");
    });

    it("removes media and collection links, but nothing else, with their product", async () => {
      const product = await addProduct();
      const collection = await addCollection();
      await orm.insert(productMedia).values({
        productId: product.id,
        mediaType: "image",
        storageKey: "synthetic/cascade.jpg",
        altText: "x",
      });
      await orm
        .insert(productCollections)
        .values({ productId: product.id, collectionId: collection.id });

      await orm.delete(products).where(eq(products.id, product.id));

      const media = await orm
        .select()
        .from(productMedia)
        .where(eq(productMedia.productId, product.id));
      const stillThere = await orm
        .select()
        .from(collections)
        .where(eq(collections.id, collection.id));
      expect(media).toEqual([]);
      expect(stillThere).toHaveLength(1);
    });

    it("rejects a category that is its own parent", async () => {
      const category = first(
        await orm.insert(categories).values({ slug: "loop", name: "Loop" }).returning(),
      );

      expect(
        await violation(
          orm
            .update(categories)
            .set({ parentId: category.id })
            .where(eq(categories.id, category.id)),
        ),
      ).toEqual({ code: CHECK, constraint: "categories_not_own_parent" });
    });
  });

  describe("dimensions", () => {
    it("rejects zero and negative dimensions", async () => {
      const product = await addProduct();

      for (const size of [{ widthMm: 0 }, { lengthMm: -2300 }]) {
        expect(await violation(addVariant(product, size))).toEqual({
          code: CHECK,
          constraint: "product_variants_dimensions_positive",
        });
      }
    });

    it("requires round and square variants to have equal sides", async () => {
      const product = await addProduct();

      expect(
        await violation(addVariant(product, { shape: "round", widthMm: 2000, lengthMm: 1800 })),
      ).toEqual({ code: CHECK, constraint: "product_variants_equal_sides" });
      await expect(
        addVariant(product, { shape: "round", widthMm: 2000, lengthMm: 2000 }),
      ).resolves.toBeDefined();
    });

    it("rejects media with only one of its two pixel dimensions", async () => {
      const product = await addProduct();

      expect(
        await violation(
          orm.insert(productMedia).values({
            productId: product.id,
            mediaType: "image",
            storageKey: "synthetic/half.jpg",
            altText: "x",
            widthPx: 2400,
          }),
        ),
      ).toEqual({ code: CHECK, constraint: "product_media_dimensions_valid" });
    });
  });

  describe("money", () => {
    it("rejects a negative price", async () => {
      expect(await violation(addVariant(await addProduct(), { pricePaise: -1 }))).toEqual({
        code: CHECK,
        constraint: "product_variants_price_nonnegative",
      });
    });

    it("rejects any currency other than INR", async () => {
      expect(await violation(addVariant(await addProduct(), { currency: "USD" }))).toEqual({
        code: CHECK,
        constraint: "product_variants_currency_inr",
      });
    });

    it("stores prices exactly, beyond the 32-bit range", async () => {
      const variant = await addVariant(await addProduct(), { pricePaise: 9_876_543_210_123 });

      expect(variant.pricePaise).toBe(9_876_543_210_123);
      expect(variant.currency).toBe("INR");
    });

    it("uses no floating-point, numeric or money column anywhere in the schema", async () => {
      const inexact = await db.admin.query(
        `SELECT table_name, column_name FROM information_schema.columns
         WHERE table_schema = 'public' AND data_type IN ('real', 'double precision', 'numeric', 'money')`,
      );

      expect(inexact.rows).toEqual([]);
    });
  });

  describe("inventory", () => {
    it("rejects negative stock", async () => {
      const variant = await addVariant(await addProduct());

      expect(
        await violation(
          orm
            .insert(inventoryLevels)
            .values({ variantId: variant.id, productType: variant.productType, onHand: -1 }),
        ),
      ).toEqual({ code: CHECK, constraint: "inventory_levels_on_hand_nonnegative" });
    });

    it("rejects reservations that are negative or exceed stock on hand", async () => {
      const variant = await addVariant(await addProduct());
      const level = { variantId: variant.id, productType: variant.productType };

      expect(
        await violation(orm.insert(inventoryLevels).values({ ...level, onHand: 2, reserved: -1 })),
      ).toEqual({ code: CHECK, constraint: "inventory_levels_reserved_nonnegative" });
      expect(
        await violation(orm.insert(inventoryLevels).values({ ...level, onHand: 2, reserved: 3 })),
      ).toEqual({ code: CHECK, constraint: "inventory_levels_reserved_within_on_hand" });
    });

    it("allows a one-of-a-kind piece at most one unit", async () => {
      const variant = await addVariant(await addProduct({ productType: "one_of_a_kind" }));
      const level = { variantId: variant.id, productType: variant.productType };

      expect(await violation(orm.insert(inventoryLevels).values({ ...level, onHand: 2 }))).toEqual({
        code: CHECK,
        constraint: "inventory_levels_one_of_a_kind_single_unit",
      });
      await expect(
        orm.insert(inventoryLevels).values({ ...level, onHand: 1 }),
      ).resolves.toBeDefined();
    });

    it("allows one inventory row per variant", async () => {
      const variant = await addVariant(await addProduct());
      const level = { variantId: variant.id, productType: variant.productType, onHand: 1 };
      await orm.insert(inventoryLevels).values(level);

      expect(await violation(orm.insert(inventoryLevels).values(level))).toEqual({
        code: UNIQUE,
        constraint: "inventory_levels_pkey",
      });
    });
  });

  describe("one-of-a-kind products", () => {
    it("rejects a second variant", async () => {
      const product = await addProduct({ productType: "one_of_a_kind" });
      await addVariant(product);

      expect(await violation(addVariant(product))).toEqual({
        code: UNIQUE,
        constraint: "product_variants_one_of_a_kind_single_idx",
      });
    });

    it("rejects two concurrent attempts to add the only variant", async () => {
      const product = await addProduct({ productType: "one_of_a_kind" });

      const outcomes = await Promise.allSettled([
        addVariant(product),
        addVariant(product),
        addVariant(product),
      ]);

      expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    });

    it("refuses to turn a multi-variant or multi-unit product into a one-of-a-kind", async () => {
      const twoVariants = await addProduct();
      await addVariant(twoVariants);
      await addVariant(twoVariants);
      const wellStocked = await addProduct();
      const variant = await addVariant(wellStocked);
      await orm
        .insert(inventoryLevels)
        .values({ variantId: variant.id, productType: "standard", onHand: 5 });

      const convert = (id: string) =>
        orm.update(products).set({ productType: "one_of_a_kind" }).where(eq(products.id, id));

      expect(await violation(convert(twoVariants.id))).toEqual({
        code: UNIQUE,
        constraint: "product_variants_one_of_a_kind_single_idx",
      });
      expect(await violation(convert(wellStocked.id))).toEqual({
        code: CHECK,
        constraint: "inventory_levels_one_of_a_kind_single_unit",
      });
    });
  });

  describe("collections", () => {
    it("rejects a duplicate product-collection relationship", async () => {
      const link = { productId: (await addProduct()).id, collectionId: (await addCollection()).id };
      await orm.insert(productCollections).values(link);

      expect(await violation(orm.insert(productCollections).values(link))).toEqual({
        code: UNIQUE,
        constraint: "product_collections_pk",
      });
    });

    it("lets one product belong to several collections", async () => {
      const product = await addProduct();
      const [a, b] = [await addCollection(), await addCollection()];

      await orm.insert(productCollections).values([
        { productId: product.id, collectionId: a.id },
        { productId: product.id, collectionId: b.id },
      ]);

      const links = await orm
        .select()
        .from(productCollections)
        .where(eq(productCollections.productId, product.id));
      expect(links).toHaveLength(2);
    });

    it("rejects a duplicate collection slug", async () => {
      await addCollection({ slug: "same-collection" });

      expect(await violation(addCollection({ slug: "same-collection" }))).toEqual({
        code: UNIQUE,
        constraint: "collections_slug_unique",
      });
    });
  });

  describe("publication state", () => {
    it("starts products, variants and collections as drafts", async () => {
      const product = await addProduct();

      expect(product.status).toBe("draft");
      expect((await addVariant(product)).status).toBe("draft");
      expect((await addCollection()).status).toBe("draft");
    });

    it("rejects states outside the allowed set", async () => {
      expect((await violation(addProduct({ status: "live" as never }))).code).toBe(INVALID_ENUM);
      expect(
        (await violation(addVariant(await addProduct(), { status: "hidden" as never }))).code,
      ).toBe(INVALID_ENUM);
    });

    it("rejects a published product or collection without a publication time", async () => {
      expect(await violation(addProduct({ status: "published" }))).toEqual({
        code: CHECK,
        constraint: "products_published_has_timestamp",
      });
      expect(await violation(addCollection({ status: "published" }))).toEqual({
        code: CHECK,
        constraint: "collections_published_has_timestamp",
      });
    });
  });

  describe("timestamps", () => {
    it("sets created_at and updated_at from the database clock", async () => {
      const product = await addProduct();

      const { rows } = await db.admin.query<{ skew_seconds: number }>(
        "SELECT abs(extract(epoch from (now() - created_at)))::float8 AS skew_seconds FROM products WHERE id = $1",
        [product.id],
      );
      expect(product.updatedAt).toEqual(product.createdAt);
      expect(rows[0]?.skew_seconds).toBeLessThan(5);
    });

    it("advances updated_at on change without the application setting it", async () => {
      const product = await addProduct();
      await new Promise((resolve) => setTimeout(resolve, 15));

      const updated = first(
        await orm
          .update(products)
          .set({ name: "Renamed" })
          .where(eq(products.id, product.id))
          .returning(),
      );

      expect(updated.createdAt).toEqual(product.createdAt);
      expect(updated.updatedAt.getTime()).toBeGreaterThan(product.updatedAt.getTime());
    });

    it("leaves updated_at alone when an update changes nothing", async () => {
      const product = await addProduct();
      await new Promise((resolve) => setTimeout(resolve, 15));

      const untouched = first(
        await orm
          .update(products)
          .set({ name: product.name })
          .where(eq(products.id, product.id))
          .returning(),
      );

      expect(untouched.updatedAt).toEqual(product.updatedAt);
    });

    it("gives every row changed in one transaction the same updated_at", async () => {
      const [a, b] = [await addProduct(), await addProduct()];

      const stamps = await orm.transaction(async (tx) => {
        const one = await tx
          .update(products)
          .set({ name: "A2" })
          .where(eq(products.id, a.id))
          .returning();
        await tx.execute(sql`SELECT pg_sleep(0.02)`);
        const two = await tx
          .update(products)
          .set({ name: "B2" })
          .where(eq(products.id, b.id))
          .returning();
        return [first(one).updatedAt, first(two).updatedAt];
      });

      expect(stamps[0]).toEqual(stamps[1]);
    });
  });
});
