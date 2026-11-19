import { CatalogError, catalogFor } from "~/lib/catalog/client.server";
import { MAX_QUERY_LENGTH } from "~/lib/catalog/discovery";
import { formatPriceRange, labelFor } from "~/lib/catalog/format";
import type { ResolvedImage } from "~/lib/catalog/types";
import { resolveImage } from "~/lib/media/resolve.server";

import type { Route } from "./+types/search-suggestions";

/*
 * A resource route (no page): suggestions for the header's search field.
 *
 * The browser asks this server, never the catalogue API, so the API's address
 * stays private, responses are validated against the contract, and images are
 * resolved by the same media layer as every other page.
 */

export interface SuggestionData {
  /** The text these suggestions are for; the field shows them only while it still holds it. */
  q: string;
  products: {
    slug: string;
    name: string;
    href: string;
    priceText: string;
    image: ResolvedImage | null;
  }[];
  refinements: { key: string; kind: string; label: string; href: string }[];
  /** True when the catalogue could not be asked; the field still submits a full search. */
  failed: boolean;
}

const KIND_LABEL = {
  material: "Material",
  collection: "Collection",
  category: "Category",
  color: "Colour",
  construction: "Construction",
} as const;

export async function loader({ request }: Route.LoaderArgs): Promise<SuggestionData> {
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim().replace(/\s+/g, " ");
  const empty: SuggestionData = { q, products: [], refinements: [], failed: false };
  if (q === "" || q.length > MAX_QUERY_LENGTH || !/[\p{L}\p{N}]/u.test(q)) return empty;

  try {
    const found = await catalogFor(request).suggest(q);
    return {
      q,
      products: found.products.map((product) => ({
        slug: product.slug,
        name: product.name,
        href: `/products/${product.slug}`,
        priceText: formatPriceRange(product.price),
        image: product.primaryImage === null ? null : resolveImage(product.primaryImage),
      })),
      refinements: found.refinements.map((item) => ({
        key: `${item.kind}:${item.value}`,
        kind: KIND_LABEL[item.kind],
        label: item.label ?? labelFor(item.value),
        href: `/shop?${new URLSearchParams({ [item.kind]: item.value }).toString()}`,
      })),
      failed: false,
    };
  } catch (error) {
    if (!(error instanceof CatalogError)) throw error;
    return { ...empty, failed: error.kind !== "invalid-request" };
  }
}
