import { AVAILABILITY_LABEL, formatInr, labelFor } from "./format";
import type { Availability } from "./types";

/*
 * The state of the shop's search, filters and order, as it lives in the URL.
 *
 *   /shop?q=wool&material=jute&material=wool&size=160x230&min_price=20000&sort=price-asc
 *
 * The URL is the only source of truth: links, Back/Forward, reload and sharing
 * all restore exactly what was chosen. Parameter names and values are the
 * catalogue API's own (see Backend search.schemas.ts); repeated parameters
 * carry several values of one filter. `discoveryParams` always writes them in
 * one canonical order, with values sorted, so equal states have equal URLs.
 *
 * Parsing here checks the *shape* of each value only. Whether "fuchsia" is a
 * colour the catalogue knows is the API's decision; the shop loader drops any
 * value the API rejects and says so, rather than duplicating its vocabulary.
 *
 * Pure functions with no browser or server dependencies.
 */

export const SORTS = ["relevance", "newest", "price-asc", "price-desc", "name-asc"] as const;
export type Sort = (typeof SORTS)[number];

export const SORT_LABEL: Record<Sort, string> = {
  relevance: "Best match",
  newest: "Newest",
  "price-asc": "Lowest price",
  "price-desc": "Highest price",
  "name-asc": "Name, A to Z",
};

/** Multi-value filters, in canonical URL order. */
export const LIST_FILTERS = [
  "category",
  "collection",
  "material",
  "construction",
  "color",
  "size",
  "shape",
  "availability",
] as const;
export type ListFilter = (typeof LIST_FILTERS)[number];

/** Filters that describe a variant. With any of these set, a product matches through one variant. */
const VARIANT_FILTERS: readonly ListFilter[] = ["color", "size", "shape", "availability"];

export const MAX_QUERY_LENGTH = 100;
const MAX_VALUES = 24;
const MAX_RUPEES = 1_000_000_000;

const VALUE = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;
const SIZE = /^\d{1,4}(?:\.\d)?x\d{1,4}(?:\.\d)?$/;
const RUPEES = /^\d{1,10}$/;

export interface DiscoveryState {
  /** Search words as typed, trimmed; "" when not searching. */
  q: string;
  filters: Record<ListFilter, string[]>;
  /** Whole rupees. */
  minPrice: number | null;
  maxPrice: number | null;
  /** Null means the default order: relevance when searching, newest otherwise. */
  sort: Sort | null;
}

/** Why part of a link was not applied. Shown to the customer as one notice. */
export type DiscoveryIssue = "query-too-long" | "query-without-words" | "unrecognised";

export function emptyState(): DiscoveryState {
  return {
    q: "",
    filters: {
      category: [],
      collection: [],
      material: [],
      construction: [],
      color: [],
      size: [],
      shape: [],
      availability: [],
    },
    minPrice: null,
    maxPrice: null,
    sort: null,
  };
}

const hasWords = (text: string): boolean => /[\p{L}\p{N}]/u.test(text);

/** Reads a page URL leniently: anything malformed is left out and reported, never fatal. */
export function parseDiscovery(params: URLSearchParams): {
  state: DiscoveryState;
  issues: DiscoveryIssue[];
} {
  const state = emptyState();
  const issues = new Set<DiscoveryIssue>();

  const q = (params.get("q") ?? "").trim().replace(/\s+/g, " ");
  if (q.length > MAX_QUERY_LENGTH) issues.add("query-too-long");
  else if (q !== "" && !hasWords(q)) issues.add("query-without-words");
  else state.q = q;

  for (const key of LIST_FILTERS) {
    const pattern = key === "size" ? SIZE : VALUE;
    const values = new Set<string>();
    for (const value of params.getAll(key)) {
      if (value.length <= 120 && pattern.test(value) && values.size < MAX_VALUES) values.add(value);
      else issues.add("unrecognised");
    }
    state.filters[key] = [...values].sort();
  }

  const rupees = (key: string): number | null => {
    const raw = params.get(key);
    if (raw === null || raw === "") return null;
    const value = RUPEES.test(raw) ? Number(raw) : NaN;
    if (Number.isNaN(value) || value > MAX_RUPEES) {
      issues.add("unrecognised");
      return null;
    }
    return value;
  };
  state.minPrice = rupees("min_price");
  state.maxPrice = rupees("max_price");
  if (state.minPrice !== null && state.maxPrice !== null && state.minPrice > state.maxPrice) {
    issues.add("unrecognised");
    state.minPrice = null;
    state.maxPrice = null;
  }

  const sort = params.get("sort");
  if (sort !== null && sort !== "") {
    if ((SORTS as readonly string[]).includes(sort) && !(sort === "relevance" && state.q === "")) {
      state.sort = sort as Sort;
    } else issues.add("unrecognised");
  }

  return { state, issues: [...issues] };
}

export function defaultSort(state: DiscoveryState): Sort {
  return state.q === "" ? "newest" : "relevance";
}

export function effectiveSort(state: DiscoveryState): Sort {
  return state.sort ?? defaultSort(state);
}

/** The canonical query string for a state: fixed parameter order, sorted values, defaults left out. */
export function discoveryParams(state: DiscoveryState, cursor?: string | null): URLSearchParams {
  const params = new URLSearchParams();
  if (state.q !== "") params.set("q", state.q);
  for (const key of LIST_FILTERS) {
    for (const value of [...state.filters[key]].sort()) params.append(key, value);
  }
  if (state.minPrice !== null) params.set("min_price", String(state.minPrice));
  if (state.maxPrice !== null) params.set("max_price", String(state.maxPrice));
  if (state.sort !== null && state.sort !== defaultSort(state)) params.set("sort", state.sort);
  if (cursor !== undefined && cursor !== null) params.set("cursor", cursor);
  return params;
}

export function discoveryHref(path: string, state: DiscoveryState, cursor?: string | null): string {
  const query = discoveryParams(state, cursor).toString();
  return query === "" ? path : `${path}?${query}`;
}

/** Filters chosen, not counting the search words or the order. */
export function filterCount(state: DiscoveryState): number {
  return (
    LIST_FILTERS.reduce((total, key) => total + state.filters[key].length, 0) +
    (state.minPrice !== null || state.maxPrice !== null ? 1 : 0)
  );
}

/** True when results match through a specific variant (and cards should open it). */
export function hasVariantFilters(state: DiscoveryState): boolean {
  return (
    VARIANT_FILTERS.some((key) => state.filters[key].length > 0) ||
    state.minPrice !== null ||
    state.maxPrice !== null
  );
}

export function withoutFilters(state: DiscoveryState): DiscoveryState {
  return { ...emptyState(), q: state.q, sort: state.sort === "relevance" ? null : state.sort };
}

/** "160x230" → "160 × 230 cm". */
export function sizeLabel(value: string): string {
  const [width, length] = value.split("x");
  return `${width ?? ""} × ${length ?? ""} cm`;
}

/** "synthetic-monsoon-edit" → "Synthetic monsoon edit", when the catalogue's own name is not at hand. */
function fromSlug(value: string): string {
  const words = value.replaceAll("-", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export type LabelLookup = Partial<Record<ListFilter, ReadonlyMap<string, string>>>;

export function valueLabel(key: ListFilter, value: string, names: LabelLookup = {}): string {
  const known = names[key]?.get(value);
  if (known !== undefined) return known;
  switch (key) {
    case "size":
      return sizeLabel(value);
    case "availability":
      return value in AVAILABILITY_LABEL
        ? AVAILABILITY_LABEL[value as Availability]
        : labelFor(value);
    case "color":
    case "construction":
    case "shape":
      return labelFor(value);
    default:
      return fromSlug(value);
  }
}

export function priceLabel(min: number | null, max: number | null): string {
  const inr = (rupees: number): string => formatInr(rupees * 100);
  if (min !== null && max !== null) return `${inr(min)}–${inr(max)}`;
  if (min !== null) return `From ${inr(min)}`;
  return `Up to ${inr(max ?? 0)}`;
}

export interface Chip {
  key: string;
  label: string;
  /** The same page with this one choice removed and every other kept. */
  href: string;
}

/** One removable chip per choice, in URL order. */
export function chipsFor(path: string, state: DiscoveryState, names: LabelLookup = {}): Chip[] {
  const chips: Chip[] = [];
  for (const key of LIST_FILTERS) {
    for (const value of state.filters[key]) {
      const next: DiscoveryState = {
        ...state,
        filters: { ...state.filters, [key]: state.filters[key].filter((item) => item !== value) },
      };
      chips.push({
        key: `${key}:${value}`,
        label: valueLabel(key, value, names),
        href: discoveryHref(path, next),
      });
    }
  }
  if (state.minPrice !== null || state.maxPrice !== null) {
    chips.push({
      key: "price",
      label: priceLabel(state.minPrice, state.maxPrice),
      href: discoveryHref(path, { ...state, minPrice: null, maxPrice: null }),
    });
  }
  return chips;
}

export const FILTER_LABEL: Record<ListFilter, string> = {
  category: "Category",
  collection: "Collection",
  material: "Material",
  construction: "Construction",
  color: "Colour",
  size: "Size",
  shape: "Shape",
  availability: "Availability",
};
