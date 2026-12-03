/*
 * The public catalogue contract. These shapes are an allowlist: a field
 * reaches a client only if it is declared here and mapped in the service.
 * Stock quantities, publication states, internal ordering and audit
 * timestamps are deliberately absent.
 */

/**
 * - `in_stock`: can be bought now.
 * - `out_of_stock`: offered for sale, but none available at present.
 * - `unavailable`: shown, but not currently offered for sale.
 */
export type Availability = "in_stock" | "out_of_stock" | "unavailable";

/** Amounts are integer paise: 100 paise = 1 INR. */
export interface Money {
  currency: "INR";
  amountPaise: number;
}

export interface PriceRange {
  currency: "INR";
  fromPaise: number;
  toPaise: number;
}

export interface Image {
  /** Object-storage key. The delivery URL is composed by the media layer (future phase). */
  assetKey: string;
  alt: string;
  widthPx: number | null;
  heightPx: number | null;
}

export interface MaterialShare {
  slug: string;
  name: string;
  percentage: number | null;
}

export interface ProductSummary {
  id: string;
  slug: string;
  name: string;
  productType: "standard" | "one_of_a_kind";
  construction: string | null;
  materials: MaterialShare[];
  primaryImage: Image | null;
  /** Lowest and highest price among the product's public variants. */
  price: PriceRange;
  variantCount: number;
  colors: string[];
  availability: Availability;
}

export interface Variant {
  /** Stable identifiers: either may be used to refer to this variant. */
  id: string;
  sku: string;
  color: { name: string; family: string; hex: string | null };
  shape: string;
  widthMm: number;
  lengthMm: number;
  price: Money;
  availability: Availability;
  /** Available now, but only a few are left. How many is not published. */
  lowStock: boolean;
}

export interface MediaItem extends Image {
  id: string;
  type: "image" | "video";
  /** Set when the media shows one specific variant. */
  variantId: string | null;
}

export interface ProductDetail {
  id: string;
  slug: string;
  name: string;
  description: string;
  productType: "standard" | "one_of_a_kind";
  category: { slug: string; name: string } | null;
  collections: { slug: string; name: string }[];
  specifications: {
    construction: string | null;
    pileHeightMm: number | null;
    thicknessMm: number | null;
    materials: MaterialShare[];
  };
  price: PriceRange;
  availability: Availability;
  variants: Variant[];
  media: MediaItem[];
}

export interface CollectionSummary {
  id: string;
  slug: string;
  name: string;
  description: string;
  /** The first image of the collection's first product; null when there is none. */
  coverImage: Image | null;
}

export interface PageInfo {
  limit: number;
  hasMore: boolean;
  /** Pass as `cursor` to fetch the next page; null on the last page. */
  nextCursor: string | null;
}

export interface ItemResponse<T> {
  data: T;
}

export interface ListResponse<T> {
  data: T[];
  page: PageInfo;
}

export interface CollectionDetailResponse {
  data: CollectionSummary & { products: ProductSummary[] };
  page: PageInfo;
}
