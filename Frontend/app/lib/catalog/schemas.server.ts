import { z } from "zod";

/*
 * The catalogue API contract, as this application depends on it.
 *
 * Every response is parsed against these schemas before use, so a change in the
 * API surfaces as a logged contract error and a 503, never as a page rendered
 * from fields that are missing or of the wrong type.
 *
 * Objects are not strict: the API may add fields without breaking the
 * storefront. Vocabulary that only affects labels (construction, shape, colour
 * family) is accepted as any string, so new values do not need a frontend
 * release. Values that drive behaviour (availability, currency, product type)
 * are validated exactly.
 */

const availabilitySchema = z.enum(["in_stock", "out_of_stock", "unavailable"]);
const productTypeSchema = z.enum(["standard", "one_of_a_kind"]);
const paise = z.number().int().nonnegative();

const imageSchema = z.object({
  assetKey: z.string(),
  alt: z.string(),
  widthPx: z.number().int().positive().nullable(),
  heightPx: z.number().int().positive().nullable(),
});

const materialSchema = z.object({
  slug: z.string(),
  name: z.string(),
  percentage: z.number().int().nullable(),
});

const priceRangeSchema = z.object({
  currency: z.literal("INR"),
  fromPaise: paise,
  toPaise: paise,
});

const pageSchema = z.object({
  limit: z.number().int().positive(),
  hasMore: z.boolean(),
  nextCursor: z.string().min(1).nullable(),
});

export const productSummarySchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  productType: productTypeSchema,
  construction: z.string().nullable(),
  materials: z.array(materialSchema),
  primaryImage: imageSchema.nullable(),
  price: priceRangeSchema,
  variantCount: z.number().int().nonnegative(),
  colors: z.array(z.string()),
  availability: availabilitySchema,
});

const variantSchema = z.object({
  id: z.string(),
  sku: z.string().min(1),
  color: z.object({ name: z.string(), family: z.string(), hex: z.string().nullable() }),
  shape: z.string(),
  widthMm: z.number().int().positive(),
  lengthMm: z.number().int().positive(),
  price: z.object({ currency: z.literal("INR"), amountPaise: paise }),
  availability: availabilitySchema,
  /** In stock, but only a few left. The quantity itself is never published. */
  lowStock: z.boolean().default(false),
});

const mediaItemSchema = imageSchema.extend({
  id: z.string(),
  type: z.enum(["image", "video"]),
  variantId: z.string().nullable(),
});

const namedLinkSchema = z.object({ slug: z.string(), name: z.string() });

export const productDetailSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  description: z.string(),
  productType: productTypeSchema,
  category: namedLinkSchema.nullable(),
  collections: z.array(namedLinkSchema),
  specifications: z.object({
    construction: z.string().nullable(),
    pileHeightMm: z.number().int().nullable(),
    thicknessMm: z.number().int().nullable(),
    materials: z.array(materialSchema),
  }),
  price: priceRangeSchema,
  availability: availabilitySchema,
  // A public product always has at least one public variant.
  variants: z.array(variantSchema).min(1),
  media: z.array(mediaItemSchema),
});

export const collectionSummarySchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  description: z.string(),
  coverImage: imageSchema.nullable().default(null),
});

export const productListResponseSchema = z.object({
  data: z.array(productSummarySchema),
  page: pageSchema,
});

export const productDetailResponseSchema = z.object({ data: productDetailSchema });

export const collectionListResponseSchema = z.object({
  data: z.array(collectionSummarySchema),
  page: pageSchema,
});

export const collectionDetailResponseSchema = z.object({
  data: collectionSummarySchema.extend({ products: z.array(productSummarySchema) }),
  page: pageSchema,
});

/* Product discovery (GET /search and /search/suggestions). */

const facetValueSchema = z.object({
  value: z.string(),
  label: z.string().nullable(),
  count: z.number().int().nonnegative(),
});

const facetsSchema = z.object({
  materials: z.array(facetValueSchema),
  constructions: z.array(facetValueSchema),
  categories: z.array(facetValueSchema),
  collections: z.array(facetValueSchema),
  colors: z.array(facetValueSchema),
  shapes: z.array(facetValueSchema),
  availability: z.array(facetValueSchema),
  sizes: z.array(
    z.object({
      value: z.string(),
      widthMm: z.number().int().positive(),
      lengthMm: z.number().int().positive(),
      count: z.number().int().nonnegative(),
    }),
  ),
  price: z.object({ currency: z.literal("INR"), minPaise: paise, maxPaise: paise }).nullable(),
});

export const searchHitSchema = productSummarySchema.extend({
  match: z.object({
    sku: z.string().min(1),
    count: z.number().int().positive(),
    price: priceRangeSchema,
  }),
});

export const searchResponseSchema = z.object({
  data: z.array(searchHitSchema),
  page: pageSchema,
  meta: z.object({
    terms: z.array(z.string()),
    sort: z.string(),
    total: z.number().int().nonnegative().nullable(),
  }),
  facets: facetsSchema.nullable(),
});

export const suggestionsResponseSchema = z.object({
  data: z.object({
    terms: z.array(z.string()),
    products: z.array(productSummarySchema),
    refinements: z.array(
      z.object({
        kind: z.enum(["material", "collection", "category", "color", "construction"]),
        value: z.string(),
        label: z.string().nullable(),
      }),
    ),
  }),
});

export type SearchResponse = z.infer<typeof searchResponseSchema>;
export type Facets = z.infer<typeof facetsSchema>;
export type SuggestionsResponse = z.infer<typeof suggestionsResponseSchema>;
