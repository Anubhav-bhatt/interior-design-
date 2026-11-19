import type { PageInfo, PriceRange, ProductSummary } from "../catalog/catalog.types.ts";
import type { Sort } from "./search.schemas.ts";

/*
 * The public contract of product discovery. As with the catalogue, these
 * shapes are an allowlist: nothing reaches a client unless it is declared here.
 */

/** The variants of a result that satisfy the variant-level filters (all of them, when none are set). */
export interface VariantMatch {
  /** The cheapest of them. Linking to the product with `?variant=<sku>` opens that variant. */
  sku: string;
  count: number;
  /** Their price range. Price sorting uses `fromPaise`. */
  price: PriceRange;
}

export type SearchHit = ProductSummary & { match: VariantMatch };

export interface FacetValue {
  /** The value to send back as a filter. */
  value: string;
  /** A display name, when the catalogue has one (materials, collections, categories). */
  label: string | null;
  /** Products that would match with this value chosen, under every other filter. */
  count: number;
}

export interface SizeFacetValue {
  /** For example "160x230": width × length in centimetres. */
  value: string;
  widthMm: number;
  lengthMm: number;
  count: number;
}

export interface Facets {
  materials: FacetValue[];
  constructions: FacetValue[];
  categories: FacetValue[];
  collections: FacetValue[];
  colors: FacetValue[];
  shapes: FacetValue[];
  availability: FacetValue[];
  sizes: SizeFacetValue[];
  /** Price span of matching variants, ignoring the price filter itself; null when nothing matches. */
  price: { currency: "INR"; minPaise: number; maxPaise: number } | null;
}

export interface SearchResponse {
  data: SearchHit[];
  page: PageInfo;
  meta: {
    /** The words searched for, normalised; empty when browsing without a query. */
    terms: string[];
    sort: Sort;
    /** Products matching the whole search. Null on continuation pages, where it is not recomputed. */
    total: number | null;
  };
  /** Null on continuation pages (requests with a cursor). */
  facets: Facets | null;
}

export interface Refinement {
  kind: "material" | "collection" | "category" | "color" | "construction";
  value: string;
  label: string | null;
}

export interface SuggestionsResponse {
  data: {
    terms: string[];
    products: ProductSummary[];
    refinements: Refinement[];
  };
}
