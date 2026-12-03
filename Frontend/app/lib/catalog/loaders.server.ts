import { data } from "react-router";

import { resolveImage } from "../media/resolve.server";
import { CatalogError } from "./client.server";
import { describeProduct, formatPriceRange } from "./format";
import type {
  CollectionCardModel,
  CollectionSummary,
  ProductCardModel,
  ProductSummary,
} from "./types";

/** What the root error boundary is told about a failed catalogue request. */
export interface CatalogErrorData {
  reason: "not-found" | "invalid-link" | "unavailable";
}

/**
 * Turns a catalogue failure into the HTTP response the page should have, so
 * server-rendered routes answer with a real 404, 400 or 503 rather than a
 * 200 that merely looks like an error. An outage is never shown as an empty list.
 */
export function failAsResponse(error: unknown): never {
  if (!(error instanceof CatalogError)) throw error;

  switch (error.kind) {
    case "not-found":
      throw data<CatalogErrorData>({ reason: "not-found" }, { status: 404 });
    case "invalid-request":
      throw data<CatalogErrorData>({ reason: "invalid-link" }, { status: 400 });
    case "unavailable":
      throw data<CatalogErrorData>({ reason: "unavailable" }, { status: 503 });
  }
}

/** Reduces an API product summary to what a card renders, with its image resolved. */
export function toCardModel(product: ProductSummary): ProductCardModel {
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    href: `/products/${product.slug}`,
    descriptor: describeProduct(product.materials, product.construction),
    priceText: formatPriceRange(product.price),
    availability: product.availability,
    oneOfAKind: product.productType === "one_of_a_kind",
    image: product.primaryImage === null ? null : resolveImage(product.primaryImage),
    imageAlt: product.primaryImage?.alt ?? product.name,
  };
}

/** Reduces an API collection summary to what a card renders, with its cover resolved. */
export function toCollectionCardModel(collection: CollectionSummary): CollectionCardModel {
  const { id, slug, name, description, coverImage } = collection;
  return {
    id,
    slug,
    name,
    description,
    image: coverImage === null ? null : resolveImage(coverImage),
    imageAlt: coverImage?.alt ?? "",
  };
}

/**
 * A search result found through its variants (a size, colour or price was
 * chosen): the card shows the price of the variants that matched and opens the
 * cheapest of them, so the product page starts on what the shopper asked for.
 */
export function toMatchedCardModel(
  product: ProductSummary,
  match: { sku: string; price: { fromPaise: number; toPaise: number } },
): ProductCardModel {
  return {
    ...toCardModel(product),
    href: `/products/${product.slug}?variant=${encodeURIComponent(match.sku)}`,
    priceText: formatPriceRange(match.price),
  };
}
