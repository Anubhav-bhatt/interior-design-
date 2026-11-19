import { createHash } from "node:crypto";

import { z } from "zod";

import { colorFamily, construction, variantShape } from "../../db/schema/index.ts";
import { ValidationError } from "../../lib/errors.ts";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from "../catalog/catalog.schemas.ts";

/*
 * The public query language of product discovery. Everything a client can send
 * is validated here, against allowlists, before it reaches SQL:
 *
 *   q                  free text, at most 100 characters
 *   material           material slug            (repeatable; OR within, AND across)
 *   color              colour family            (repeatable)
 *   size               WIDTHxLENGTH in cm       (repeatable; exact, e.g. 160x230)
 *   shape              variant shape            (repeatable)
 *   construction       construction             (repeatable)
 *   availability       in_stock | out_of_stock | unavailable (repeatable)
 *   collection         collection slug          (repeatable)
 *   category           category slug            (repeatable; includes sub-categories)
 *   min_price          whole rupees
 *   max_price          whole rupees
 *   sort               relevance | newest | price-asc | price-desc | name-asc
 *   limit, cursor      pagination
 *
 * Unknown parameters are rejected, never ignored.
 */

export const MAX_QUERY_LENGTH = 100;
/** Words used from one query. Further words are ignored. */
export const MAX_TERMS = 8;
/** Values accepted for one repeatable filter. */
export const MAX_FILTER_VALUES = 24;
/** ₹100 crore: far above any rug, and its paise value is still an exact JavaScript integer. */
export const MAX_PRICE_RUPEES = 1_000_000_000;
export const MAX_SUGGESTIONS = 6;

export const SORTS = ["relevance", "newest", "price-asc", "price-desc", "name-asc"] as const;
export type Sort = (typeof SORTS)[number];

export const AVAILABILITIES = ["in_stock", "out_of_stock", "unavailable"] as const;

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Centimetres with at most one decimal, so every accepted size is a whole number of millimetres. */
const SIZE = /^(\d{1,4})(?:\.(\d))?x(\d{1,4})(?:\.(\d))?$/;
const MAX_DIMENSION_MM = 30_000;

/**
 * The words of a query, as both the search and its cursors understand them:
 * Unicode-normalised, lower-cased, split on anything that is not a letter, mark
 * or digit, without duplicates. Punctuation and operators therefore never reach
 * PostgreSQL's query parser.
 */
export function searchTerms(q: string): string[] {
  const words = q
    .normalize("NFKC")
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((word) => word !== "");
  return [...new Set(words)].slice(0, MAX_TERMS);
}

/** Accepts `?x=a` and `?x=a&x=b`; yields distinct values in a stable order. */
function multi<T extends string>(item: z.ZodType<T>) {
  return z
    .union([item, z.array(item).max(MAX_FILTER_VALUES, `At most ${MAX_FILTER_VALUES} values`)])
    .optional()
    .transform((value): T[] => {
      const values = value === undefined ? [] : Array.isArray(value) ? value : [value];
      return [...new Set(values)].sort();
    });
}

const slug = z
  .string()
  .max(120, "Must be at most 120 characters")
  .regex(SLUG, "Must be lowercase letters, digits and single hyphens");

export interface SizeFilter {
  widthMm: number;
  lengthMm: number;
}

/** "160x230" → 1600 × 2300 mm, using integers only. Null when not a valid size. */
export function parseSize(value: string): SizeFilter | null {
  const match = SIZE.exec(value);
  if (match === null) return null;
  const widthMm = Number(match[1]) * 10 + Number(match[2] ?? 0);
  const lengthMm = Number(match[3]) * 10 + Number(match[4] ?? 0);
  if (widthMm < 1 || lengthMm < 1 || widthMm > MAX_DIMENSION_MM || lengthMm > MAX_DIMENSION_MM) {
    return null;
  }
  return { widthMm, lengthMm };
}

/** 1600 × 2300 mm → "160x230"; 1255 mm → "125.5". The inverse of `parseSize`. */
export function sizeKey({ widthMm, lengthMm }: SizeFilter): string {
  const cm = (mm: number): string =>
    mm % 10 === 0 ? String(mm / 10) : `${Math.trunc(mm / 10)}.${mm % 10}`;
  return `${cm(widthMm)}x${cm(lengthMm)}`;
}

const size = z.string().refine((value) => parseSize(value) !== null, {
  message: "Must be WIDTHxLENGTH in centimetres, for example 160x230",
});

const rupees = z
  .string()
  .regex(/^\d{1,10}$/, "Must be a whole number of rupees")
  .transform(Number)
  .pipe(z.number().max(MAX_PRICE_RUPEES, `Must be at most ${MAX_PRICE_RUPEES}`))
  .optional();

const text = z
  .string()
  .max(MAX_QUERY_LENGTH, `Must be at most ${MAX_QUERY_LENGTH} characters`)
  .optional();

const limit = z
  .string()
  .regex(/^[1-9]\d{0,2}$/, `Must be a whole number between 1 and ${MAX_PAGE_SIZE}`)
  .transform(Number)
  .pipe(z.number().max(MAX_PAGE_SIZE, `Must be at most ${MAX_PAGE_SIZE}`))
  .default(DEFAULT_PAGE_SIZE);

export const searchQuerySchema = z
  .strictObject({
    q: text,
    material: multi(slug),
    collection: multi(slug),
    category: multi(slug),
    construction: multi(z.enum(construction.enumValues)),
    color: multi(z.enum(colorFamily.enumValues)),
    shape: multi(z.enum(variantShape.enumValues)),
    availability: multi(z.enum(AVAILABILITIES)),
    size: multi(size),
    min_price: rupees,
    max_price: rupees,
    sort: z.enum(SORTS).optional(),
    limit,
    cursor: z.string().min(1).max(2048).optional(),
  })
  .superRefine((query, context) => {
    if (
      query.min_price !== undefined &&
      query.max_price !== undefined &&
      query.min_price > query.max_price
    ) {
      context.addIssue({
        code: "custom",
        path: ["min_price"],
        message: "Must not be greater than max_price",
      });
    }
    const terms = query.q === undefined ? [] : searchTerms(query.q);
    if (query.q !== undefined && query.q.trim() !== "" && terms.length === 0) {
      context.addIssue({
        code: "custom",
        path: ["q"],
        message: "Must contain at least one letter or digit",
      });
    }
    if (query.sort === "relevance" && terms.length === 0) {
      context.addIssue({
        code: "custom",
        path: ["sort"],
        message: "Relevance needs a search query (q)",
      });
    }
  });

export type SearchQuery = z.infer<typeof searchQuerySchema>;

export const suggestionQuerySchema = z
  .strictObject({
    q: z.string().min(1).max(MAX_QUERY_LENGTH, `Must be at most ${MAX_QUERY_LENGTH} characters`),
  })
  .superRefine((query, context) => {
    if (searchTerms(query.q).length === 0) {
      context.addIssue({
        code: "custom",
        path: ["q"],
        message: "Must contain at least one letter or digit",
      });
    }
  });

/** Everything that decides which products match and in what order. */
export interface SearchCriteria {
  terms: string[];
  materials: string[];
  collections: string[];
  categories: string[];
  constructions: (typeof construction.enumValues)[number][];
  colors: (typeof colorFamily.enumValues)[number][];
  shapes: (typeof variantShape.enumValues)[number][];
  availability: (typeof AVAILABILITIES)[number][];
  sizes: SizeFilter[];
  /** Integer paise. Rupees are multiplied by 100 as integers; no fractions are involved. */
  minPricePaise: number | null;
  maxPricePaise: number | null;
  sort: Sort;
}

export function toCriteria(query: SearchQuery): SearchCriteria {
  const terms = query.q === undefined ? [] : searchTerms(query.q);
  return {
    terms,
    materials: query.material,
    collections: query.collection,
    categories: query.category,
    constructions: query.construction,
    colors: query.color,
    shapes: query.shape,
    availability: query.availability,
    sizes: query.size.flatMap((value) => parseSize(value) ?? []),
    minPricePaise: query.min_price === undefined ? null : query.min_price * 100,
    maxPricePaise: query.max_price === undefined ? null : query.max_price * 100,
    sort: query.sort ?? (terms.length > 0 ? "relevance" : "newest"),
  };
}

/**
 * Identifies one search: its words, filters and order. A cursor carries the
 * fingerprint of the search that issued it, so it cannot be used to continue a
 * different one.
 */
export function fingerprint(criteria: SearchCriteria): string {
  const canonical = JSON.stringify([
    criteria.terms,
    criteria.materials,
    criteria.collections,
    criteria.categories,
    criteria.constructions,
    criteria.colors,
    criteria.shapes,
    criteria.availability,
    criteria.sizes.map(sizeKey),
    criteria.minPricePaise,
    criteria.maxPricePaise,
    criteria.sort,
  ]);
  return createHash("sha256").update(canonical).digest("hex").slice(0, 16);
}

/*
 * Search cursors: base64url JSON, like the catalogue's. `o` is the order the
 * cursor belongs to and `f` the fingerprint of its search; the remaining fields
 * are the sort key of the last row returned.
 */
const MAX_DATE_MS = 8.64e15;
const base = {
  k: z.literal("s"),
  f: z.string().regex(/^[0-9a-f]{16}$/),
  id: z.string().regex(UUID),
};
const publishedAt = z.number().int().min(0).max(MAX_DATE_MS);

export const searchCursorSchema = z.discriminatedUnion("o", [
  z.strictObject({ ...base, o: z.literal("newest"), t: publishedAt }),
  z.strictObject({ ...base, o: z.literal("price-asc"), p: z.number().int().min(0) }),
  z.strictObject({ ...base, o: z.literal("price-desc"), p: z.number().int().min(0) }),
  z.strictObject({ ...base, o: z.literal("name-asc"), n: z.string().min(1).max(200) }),
  z.strictObject({
    ...base,
    o: z.literal("relevance"),
    // An exact decimal, as text: a relevance score never passes through a float.
    r: z.string().regex(/^\d{1,9}(\.\d{1,6})?$/),
    t: publishedAt,
  }),
]);

export type SearchCursor = z.infer<typeof searchCursorSchema>;

/** Rejects a cursor issued for another order or another search. */
export function assertCursorMatches(cursor: SearchCursor | null, criteria: SearchCriteria): void {
  if (cursor === null) return;
  if (cursor.o !== criteria.sort || cursor.f !== fingerprint(criteria)) {
    throw new ValidationError([
      {
        path: "cursor",
        message: "This cursor belongs to a different search. Start again from the first page.",
      },
    ]);
  }
}
