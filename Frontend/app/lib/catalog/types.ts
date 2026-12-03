import type { z } from "zod";

import type {
  collectionSummarySchema,
  productDetailSchema,
  productSummarySchema,
} from "./schemas.server";

/*
 * Types only. They are inferred from the server-side contract schemas, so there
 * is one definition of the API's shape; nothing here reaches the browser bundle.
 */

export type ProductSummary = z.infer<typeof productSummarySchema>;
export type ProductDetail = z.infer<typeof productDetailSchema>;
export type CollectionSummary = z.infer<typeof collectionSummarySchema>;
export type Variant = ProductDetail["variants"][number];
export type Availability = Variant["availability"];
export type MaterialShare = ProductSummary["materials"][number];

/** An image the browser can load. Produced on the server by the media resolver. */
export interface ResolvedImage {
  /** Fallback for browsers that do not use `sources`. */
  src: string;
  /**
   * Responsive candidates, best format first. Empty when only the image as
   * supplied exists. `type` is null when the provider negotiates the format.
   */
  sources: { type: string | null; srcSet: string }[];
  /** Largest available rendition, fetched only when the customer zooms. */
  zoomSrc: string;
  width: number | null;
  height: number | null;
  /** True for licensed example imagery shown on synthetic test products. Never a photo of the product. */
  demonstration: boolean;
  /** Who made the image and under what licence, when it is third-party; null for owned photography. */
  credit: ImageCredit | null;
}

export interface ImageCredit {
  creator: string;
  license: string;
  licenseUrl: string;
  /** Anchor on the image credits page. */
  anchor: string;
}

/** What a product card needs, and nothing more. Built on the server. */
export interface ProductCardModel {
  id: string;
  slug: string;
  name: string;
  /** Where the card leads: the product, or the variant that matched the shopper's filters. */
  href: string;
  /** For example "Wool, Silk · Hand-tufted". Null when nothing is verified. */
  descriptor: string | null;
  priceText: string;
  availability: Availability;
  oneOfAKind: boolean;
  image: ResolvedImage | null;
  imageAlt: string;
}

/** What a collection card needs. Built on the server. */
export interface CollectionCardModel {
  id: string;
  slug: string;
  name: string;
  description: string;
  image: ResolvedImage | null;
  imageAlt: string;
}

/** One page of a cursor-paginated list, as returned by a route loader. */
export interface ProductPage {
  products: ProductCardModel[];
  /** The cursor this page was requested with; null for the first page. */
  cursor: string | null;
  /** The cursor for the following page; null when there is none. */
  nextCursor: string | null;
  /** False when this is a later page opened directly, without the pages before it. */
  fromStart: boolean;
}
