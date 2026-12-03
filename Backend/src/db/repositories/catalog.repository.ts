import { and, asc, desc, eq, exists, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

import type { Orm } from "../database.ts";
import {
  categories,
  collections,
  inventoryLevels,
  materials,
  productCollections,
  productMaterials,
  productMedia,
  products,
  productVariants,
} from "../schema/index.ts";

/*
 * Read-only access to the public catalogue.
 *
 * Visibility rules live here, in SQL, so no caller can forget them:
 *   - a product is public when it is published AND has a published variant;
 *   - a variant is public when it is published and its product is public;
 *   - media tied to a variant is public only if that variant is;
 *   - a collection is public when it is published.
 *
 * Each method runs in one REPEATABLE READ, READ ONLY transaction: a request
 * uses exactly one pooled connection, sees one consistent snapshot, and issues
 * a fixed number of statements regardless of page size (no N+1).
 */

export type Executor = Pick<Orm, "select" | "selectDistinctOn">;

export const SNAPSHOT = { isolationLevel: "repeatable read", accessMode: "read only" } as const;

/**
 * Written as a literal rather than a bound parameter so the planner can always
 * match the partial index `products_published_listing_idx`.
 */
export const isPublished = (status: AnyPgColumn): SQL => sql`${status} = 'published'`;

const hasStock = sql<boolean>`coalesce(${inventoryLevels.onHand} - ${inventoryLevels.reserved}, 0) > 0`;

/** At or below this many, a customer is told that only a few are left. The number itself stays here. */
export const LOW_STOCK_LIMIT = 3;
/** A one-of-a-kind piece is always the last one, which the page already says in better words. */
const fewLeft = sql<boolean>`(${productVariants.productType} = 'standard' AND coalesce(${inventoryLevels.onHand} - ${inventoryLevels.reserved}, 0) BETWEEN 1 AND ${sql.raw(String(LOW_STOCK_LIMIT))})`;

export function hasPublishedVariant(tx: Executor): SQL {
  return exists(
    tx
      .select({ one: sql`1` })
      .from(productVariants)
      .where(and(eq(productVariants.productId, products.id), isPublished(productVariants.status))),
  );
}

const summaryColumns = {
  id: products.id,
  slug: products.slug,
  name: products.name,
  productType: products.productType,
  construction: products.construction,
  // Exact: the column has millisecond precision.
  publishedAtMs: sql<number>`(extract(epoch from ${products.publishedAt}) * 1000)::bigint`.mapWith(
    Number,
  ),
};

export interface ProductListCursor {
  publishedAtMs: number;
  id: string;
}

export interface PositionCursor {
  position: number;
  id: string;
}

export interface PageRequest<C> {
  limit: number;
  after: C | null;
}

export interface PageResult<T> {
  rows: T[];
  hasMore: boolean;
}

export interface MaterialRecord {
  slug: string;
  name: string;
  percentage: number | null;
}

export interface ImageRecord {
  storageKey: string;
  altText: string;
  widthPx: number | null;
  heightPx: number | null;
}

export interface ProductSummaryRecord {
  id: string;
  slug: string;
  name: string;
  productType: (typeof products.$inferSelect)["productType"];
  construction: (typeof products.$inferSelect)["construction"];
  publishedAtMs: number;
  variantCount: number;
  minPricePaise: number;
  maxPricePaise: number;
  colorNames: string[];
  /** At least one public variant is offered for sale. */
  anyActive: boolean;
  /** At least one public variant is offered for sale and has stock. */
  anyInStock: boolean;
  primaryImage: ImageRecord | null;
  materials: MaterialRecord[];
}

export type CollectionProductRecord = ProductSummaryRecord & { position: number };

export interface VariantRecord {
  id: string;
  sku: string;
  salesStatus: (typeof productVariants.$inferSelect)["salesStatus"];
  colorName: string;
  colorFamily: (typeof productVariants.$inferSelect)["colorFamily"];
  colorHex: string | null;
  shape: (typeof productVariants.$inferSelect)["shape"];
  widthMm: number;
  lengthMm: number;
  pricePaise: number;
  /** Stock is reduced to a boolean here; quantities never leave the repository. */
  hasStock: boolean;
  /** In stock, but only a few are left. */
  fewLeft: boolean;
}

export interface MediaRecord extends ImageRecord {
  id: string;
  mediaType: (typeof productMedia.$inferSelect)["mediaType"];
  variantId: string | null;
}

export interface ProductDetailRecord {
  id: string;
  slug: string;
  name: string;
  description: string;
  productType: (typeof products.$inferSelect)["productType"];
  construction: (typeof products.$inferSelect)["construction"];
  pileHeightMm: number | null;
  thicknessMm: number | null;
  category: { slug: string; name: string } | null;
  variants: VariantRecord[];
  media: MediaRecord[];
  materials: MaterialRecord[];
  collections: { slug: string; name: string }[];
}

export interface CollectionRecord {
  id: string;
  slug: string;
  name: string;
  description: string;
  position: number;
  /** The first image of its first public product; null when there is none. */
  coverImage: ImageRecord | null;
}

export interface CatalogRepository {
  listProducts(page: PageRequest<ProductListCursor>): Promise<PageResult<ProductSummaryRecord>>;
  findProductBySlug(slug: string): Promise<ProductDetailRecord | null>;
  listCollections(page: PageRequest<PositionCursor>): Promise<PageResult<CollectionRecord>>;
  findCollectionBySlug(
    slug: string,
    page: PageRequest<PositionCursor>,
  ): Promise<{
    collection: CollectionRecord;
    products: PageResult<CollectionProductRecord>;
  } | null>;
}

/** Fetches one row more than asked for, to learn whether another page exists. */
export function toPage<T>(rows: T[], limit: number): PageResult<T> {
  return { rows: rows.slice(0, limit), hasMore: rows.length > limit };
}

/** The cover of each collection: the first image of its first public product. One query for the page. */
async function withCovers<T extends { id: string }>(
  tx: Executor,
  rows: T[],
): Promise<(T & { coverImage: ImageRecord | null })[]> {
  if (rows.length === 0) return [];
  const covers = await tx
    .selectDistinctOn([productCollections.collectionId], {
      collectionId: productCollections.collectionId,
      storageKey: productMedia.storageKey,
      altText: productMedia.altText,
      widthPx: productMedia.widthPx,
      heightPx: productMedia.heightPx,
    })
    .from(productCollections)
    .innerJoin(products, eq(products.id, productCollections.productId))
    .innerJoin(productMedia, eq(productMedia.productId, products.id))
    .leftJoin(productVariants, eq(productVariants.id, productMedia.variantId))
    .where(
      and(
        inArray(
          productCollections.collectionId,
          rows.map((row) => row.id),
        ),
        isPublished(products.status),
        hasPublishedVariant(tx),
        eq(productMedia.mediaType, "image"),
        or(isNull(productMedia.variantId), isPublished(productVariants.status)),
      ),
    )
    .orderBy(
      productCollections.collectionId,
      productCollections.position,
      productCollections.productId,
      productMedia.position,
      productMedia.id,
    );
  const byCollection = new Map(
    covers.map(({ collectionId, ...image }) => [collectionId, image] as const),
  );
  return rows.map((row) => ({ ...row, coverImage: byCollection.get(row.id) ?? null }));
}

export type SummaryBase = Pick<
  ProductSummaryRecord,
  "id" | "slug" | "name" | "productType" | "construction" | "publishedAtMs"
>;

/**
 * Completes a page of products with three batched queries (variant
 * aggregates, first image, materials), each keyed by the page's product IDs.
 */
export async function withSummaryDetails<T extends SummaryBase>(
  tx: Executor,
  base: T[],
): Promise<(T & Omit<ProductSummaryRecord, keyof SummaryBase>)[]> {
  if (base.length === 0) return [];
  const ids = base.map((row) => row.id);

  const variantStats = await tx
    .select({
      productId: productVariants.productId,
      variantCount: sql<number>`count(*)`.mapWith(Number),
      minPricePaise: sql<number>`min(${productVariants.pricePaise})`.mapWith(Number),
      maxPricePaise: sql<number>`max(${productVariants.pricePaise})`.mapWith(Number),
      colorNames: sql<
        string[]
      >`array_agg(DISTINCT ${productVariants.colorName} ORDER BY ${productVariants.colorName})`,
      anyActive: sql<boolean>`bool_or(${productVariants.salesStatus} = 'active')`,
      anyInStock: sql<boolean>`bool_or(${productVariants.salesStatus} = 'active' AND ${hasStock})`,
    })
    .from(productVariants)
    .leftJoin(inventoryLevels, eq(inventoryLevels.variantId, productVariants.id))
    .where(and(inArray(productVariants.productId, ids), isPublished(productVariants.status)))
    .groupBy(productVariants.productId);

  const images = await tx
    .selectDistinctOn([productMedia.productId], {
      productId: productMedia.productId,
      storageKey: productMedia.storageKey,
      altText: productMedia.altText,
      widthPx: productMedia.widthPx,
      heightPx: productMedia.heightPx,
    })
    .from(productMedia)
    .leftJoin(productVariants, eq(productVariants.id, productMedia.variantId))
    .where(
      and(
        inArray(productMedia.productId, ids),
        eq(productMedia.mediaType, "image"),
        or(isNull(productMedia.variantId), isPublished(productVariants.status)),
      ),
    )
    .orderBy(productMedia.productId, productMedia.position, productMedia.id);

  const materialRows = await tx
    .select({
      productId: productMaterials.productId,
      slug: materials.slug,
      name: materials.name,
      percentage: productMaterials.percentage,
    })
    .from(productMaterials)
    .innerJoin(materials, eq(materials.id, productMaterials.materialId))
    .where(inArray(productMaterials.productId, ids))
    .orderBy(productMaterials.productId, productMaterials.position, materials.slug);

  const statsById = new Map(variantStats.map((row) => [row.productId, row]));
  const imageById = new Map(images.map((row) => [row.productId, row]));
  const materialsById = Map.groupBy(materialRows, (row) => row.productId);

  return base.flatMap((row) => {
    const stats = statsById.get(row.id);
    // Cannot happen inside one snapshot, since the page query required a public variant.
    if (stats === undefined) return [];
    const image = imageById.get(row.id);
    return [
      {
        ...row,
        variantCount: stats.variantCount,
        minPricePaise: stats.minPricePaise,
        maxPricePaise: stats.maxPricePaise,
        colorNames: stats.colorNames,
        anyActive: stats.anyActive,
        anyInStock: stats.anyInStock,
        primaryImage:
          image === undefined
            ? null
            : {
                storageKey: image.storageKey,
                altText: image.altText,
                widthPx: image.widthPx,
                heightPx: image.heightPx,
              },
        materials: (materialsById.get(row.id) ?? []).map((material) => ({
          slug: material.slug,
          name: material.name,
          percentage: material.percentage,
        })),
      },
    ];
  });
}

export function createCatalogRepository(orm: Orm): CatalogRepository {
  return {
    listProducts({ limit, after }) {
      return orm.transaction(async (tx) => {
        const page = toPage(
          await tx
            .select(summaryColumns)
            .from(products)
            .where(
              and(
                isPublished(products.status),
                hasPublishedVariant(tx),
                after === null
                  ? undefined
                  : sql`(${products.publishedAt}, ${products.id}) < (${new Date(after.publishedAtMs).toISOString()}::timestamptz, ${after.id}::uuid)`,
              ),
            )
            .orderBy(desc(products.publishedAt), desc(products.id))
            .limit(limit + 1),
          limit,
        );
        return { rows: await withSummaryDetails(tx, page.rows), hasMore: page.hasMore };
      }, SNAPSHOT);
    },

    findProductBySlug(slug) {
      return orm.transaction(async (tx) => {
        const [product] = await tx
          .select({
            id: products.id,
            slug: products.slug,
            name: products.name,
            description: products.description,
            productType: products.productType,
            construction: products.construction,
            pileHeightMm: products.pileHeightMm,
            thicknessMm: products.thicknessMm,
            categorySlug: categories.slug,
            categoryName: categories.name,
          })
          .from(products)
          .leftJoin(categories, eq(categories.id, products.categoryId))
          .where(
            and(eq(products.slug, slug), isPublished(products.status), hasPublishedVariant(tx)),
          )
          .limit(1);
        if (product === undefined) return null;

        const variants = await tx
          .select({
            id: productVariants.id,
            sku: productVariants.sku,
            salesStatus: productVariants.salesStatus,
            colorName: productVariants.colorName,
            colorFamily: productVariants.colorFamily,
            colorHex: productVariants.colorHex,
            shape: productVariants.shape,
            widthMm: productVariants.widthMm,
            lengthMm: productVariants.lengthMm,
            pricePaise: productVariants.pricePaise,
            hasStock,
            fewLeft,
          })
          .from(productVariants)
          .leftJoin(inventoryLevels, eq(inventoryLevels.variantId, productVariants.id))
          .where(
            and(eq(productVariants.productId, product.id), isPublished(productVariants.status)),
          )
          .orderBy(productVariants.position, productVariants.id);

        const media = await tx
          .select({
            id: productMedia.id,
            mediaType: productMedia.mediaType,
            variantId: productMedia.variantId,
            storageKey: productMedia.storageKey,
            altText: productMedia.altText,
            widthPx: productMedia.widthPx,
            heightPx: productMedia.heightPx,
          })
          .from(productMedia)
          .leftJoin(productVariants, eq(productVariants.id, productMedia.variantId))
          .where(
            and(
              eq(productMedia.productId, product.id),
              or(isNull(productMedia.variantId), isPublished(productVariants.status)),
            ),
          )
          .orderBy(productMedia.position, productMedia.id);

        const productMaterialRows = await tx
          .select({
            slug: materials.slug,
            name: materials.name,
            percentage: productMaterials.percentage,
          })
          .from(productMaterials)
          .innerJoin(materials, eq(materials.id, productMaterials.materialId))
          .where(eq(productMaterials.productId, product.id))
          .orderBy(productMaterials.position, materials.slug);

        const memberOf = await tx
          .select({ slug: collections.slug, name: collections.name })
          .from(productCollections)
          .innerJoin(collections, eq(collections.id, productCollections.collectionId))
          .where(and(eq(productCollections.productId, product.id), isPublished(collections.status)))
          .orderBy(collections.position, collections.id);

        const { categorySlug, categoryName, ...core } = product;
        return {
          ...core,
          category:
            categorySlug === null || categoryName === null
              ? null
              : { slug: categorySlug, name: categoryName },
          variants,
          media,
          materials: productMaterialRows,
          collections: memberOf,
        };
      }, SNAPSHOT);
    },

    listCollections({ limit, after }) {
      return orm.transaction(async (tx) => {
        const rows = await tx
          .select({
            id: collections.id,
            slug: collections.slug,
            name: collections.name,
            description: collections.description,
            position: collections.position,
          })
          .from(collections)
          .where(
            and(
              isPublished(collections.status),
              after === null
                ? undefined
                : sql`(${collections.position}, ${collections.id}) > (${after.position}::integer, ${after.id}::uuid)`,
            ),
          )
          .orderBy(asc(collections.position), asc(collections.id))
          .limit(limit + 1);
        const page = toPage(rows, limit);
        return { rows: await withCovers(tx, page.rows), hasMore: page.hasMore };
      }, SNAPSHOT);
    },

    findCollectionBySlug(slug, { limit, after }) {
      return orm.transaction(async (tx) => {
        const [collection] = await tx
          .select({
            id: collections.id,
            slug: collections.slug,
            name: collections.name,
            description: collections.description,
            position: collections.position,
          })
          .from(collections)
          .where(and(eq(collections.slug, slug), isPublished(collections.status)))
          .limit(1);
        if (collection === undefined) return null;

        const page = toPage(
          await tx
            .select({ ...summaryColumns, position: productCollections.position })
            .from(productCollections)
            .innerJoin(products, eq(products.id, productCollections.productId))
            .where(
              and(
                eq(productCollections.collectionId, collection.id),
                isPublished(products.status),
                hasPublishedVariant(tx),
                after === null
                  ? undefined
                  : sql`(${productCollections.position}, ${productCollections.productId}) > (${after.position}::integer, ${after.id}::uuid)`,
              ),
            )
            .orderBy(asc(productCollections.position), asc(productCollections.productId))
            .limit(limit + 1),
          limit,
        );

        const [covered] = await withCovers(tx, [collection]);
        return {
          collection: covered ?? { ...collection, coverImage: null },
          products: { rows: await withSummaryDetails(tx, page.rows), hasMore: page.hasMore },
        };
      }, SNAPSHOT);
    },
  };
}
