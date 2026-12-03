import type {
  CatalogRepository,
  CollectionRecord,
  ImageRecord,
  ProductSummaryRecord,
  VariantRecord,
} from "../../db/repositories/catalog.repository.ts";
import { AppError } from "../../lib/errors.ts";
import {
  collectionCursorSchema,
  collectionProductCursorSchema,
  decodeCursor,
  encodeCursor,
  productCursorSchema,
} from "./catalog.schemas.ts";
import type {
  Availability,
  CollectionDetailResponse,
  CollectionSummary,
  Image,
  ItemResponse,
  ListResponse,
  PageInfo,
  ProductDetail,
  ProductSummary,
  Variant,
} from "./catalog.types.ts";

export interface PageQuery {
  limit: number;
  cursor?: string | undefined;
}

export interface CatalogService {
  listProducts(query: PageQuery): Promise<ListResponse<ProductSummary>>;
  getProduct(slug: string): Promise<ItemResponse<ProductDetail>>;
  listCollections(query: PageQuery): Promise<ListResponse<CollectionSummary>>;
  getCollection(slug: string, query: PageQuery): Promise<CollectionDetailResponse>;
}

/** The single rule that turns sale status and stock into what a customer is told. */
export function availabilityOf(offeredForSale: boolean, inStock: boolean): Availability {
  if (!offeredForSale) return "unavailable";
  return inStock ? "in_stock" : "out_of_stock";
}

/** A product is as available as its most available variant. */
function bestAvailability(variants: readonly Variant[]): Availability {
  if (variants.some((variant) => variant.availability === "in_stock")) return "in_stock";
  if (variants.some((variant) => variant.availability === "out_of_stock")) return "out_of_stock";
  return "unavailable";
}

function toImage(record: ImageRecord): Image {
  return {
    assetKey: record.storageKey,
    alt: record.altText,
    widthPx: record.widthPx,
    heightPx: record.heightPx,
  };
}

export function toSummary(record: ProductSummaryRecord): ProductSummary {
  return {
    id: record.id,
    slug: record.slug,
    name: record.name,
    productType: record.productType,
    construction: record.construction,
    materials: record.materials,
    primaryImage: record.primaryImage === null ? null : toImage(record.primaryImage),
    price: { currency: "INR", fromPaise: record.minPricePaise, toPaise: record.maxPricePaise },
    variantCount: record.variantCount,
    colors: record.colorNames,
    availability: availabilityOf(record.anyActive, record.anyInStock),
  };
}

function toVariant(record: VariantRecord): Variant {
  return {
    id: record.id,
    sku: record.sku,
    color: { name: record.colorName, family: record.colorFamily, hex: record.colorHex },
    shape: record.shape,
    widthMm: record.widthMm,
    lengthMm: record.lengthMm,
    price: { currency: "INR", amountPaise: record.pricePaise },
    availability: availabilityOf(record.salesStatus === "active", record.hasStock),
    lowStock: record.salesStatus === "active" && record.fewLeft,
  };
}

function toCollection(record: CollectionRecord): CollectionSummary {
  return {
    id: record.id,
    slug: record.slug,
    name: record.name,
    description: record.description,
    coverImage: record.coverImage === null ? null : toImage(record.coverImage),
  };
}

export function pageInfo(
  limit: number,
  hasMore: boolean,
  nextCursor: string | undefined,
): PageInfo {
  return { limit, hasMore, nextCursor: hasMore && nextCursor !== undefined ? nextCursor : null };
}

/** One message for "does not exist" and "exists but is not public", so neither can be told apart. */
function notFound(resource: string): AppError {
  return new AppError(404, "NOT_FOUND", `${resource} not found.`);
}

export function createCatalogService(repository: CatalogRepository): CatalogService {
  return {
    async listProducts({ limit, cursor }) {
      const decoded = decodeCursor(cursor, productCursorSchema);
      const { rows, hasMore } = await repository.listProducts({
        limit,
        after: decoded === null ? null : { publishedAtMs: decoded.t, id: decoded.id },
      });
      const last = rows.at(-1);
      return {
        data: rows.map(toSummary),
        page: pageInfo(
          limit,
          hasMore,
          last && encodeCursor({ k: "p", t: last.publishedAtMs, id: last.id }),
        ),
      };
    },

    async getProduct(slug) {
      const record = await repository.findProductBySlug(slug);
      if (record === null) throw notFound("Product");

      const variants = record.variants.map(toVariant);
      const prices = record.variants.map((variant) => variant.pricePaise);
      return {
        data: {
          id: record.id,
          slug: record.slug,
          name: record.name,
          description: record.description,
          productType: record.productType,
          category: record.category,
          collections: record.collections,
          specifications: {
            construction: record.construction,
            pileHeightMm: record.pileHeightMm,
            thicknessMm: record.thicknessMm,
            materials: record.materials,
          },
          price: { currency: "INR", fromPaise: Math.min(...prices), toPaise: Math.max(...prices) },
          availability: bestAvailability(variants),
          variants,
          media: record.media.map((item) => ({
            id: item.id,
            type: item.mediaType,
            variantId: item.variantId,
            ...toImage(item),
          })),
        },
      };
    },

    async listCollections({ limit, cursor }) {
      const decoded = decodeCursor(cursor, collectionCursorSchema);
      const { rows, hasMore } = await repository.listCollections({
        limit,
        after: decoded === null ? null : { position: decoded.p, id: decoded.id },
      });
      const last = rows.at(-1);
      return {
        data: rows.map(toCollection),
        page: pageInfo(
          limit,
          hasMore,
          last && encodeCursor({ k: "c", p: last.position, id: last.id }),
        ),
      };
    },

    async getCollection(slug, { limit, cursor }) {
      const decoded = decodeCursor(cursor, collectionProductCursorSchema);
      const found = await repository.findCollectionBySlug(slug, {
        limit,
        after: decoded === null ? null : { position: decoded.p, id: decoded.id },
      });
      if (found === null) throw notFound("Collection");

      const { collection, products } = found;
      const last = products.rows.at(-1);
      return {
        data: {
          ...toCollection(collection),
          products: products.rows.map(toSummary),
        },
        page: pageInfo(
          limit,
          products.hasMore,
          last && encodeCursor({ k: "cp", p: last.position, id: last.id }),
        ),
      };
    },
  };
}
