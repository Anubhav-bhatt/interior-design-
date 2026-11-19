import type { SearchHitRecord, SearchRepository } from "../../db/repositories/search.repository.ts";
import { decodeCursor, encodeCursor } from "../catalog/catalog.schemas.ts";
import { pageInfo, toSummary } from "../catalog/catalog.service.ts";
import {
  assertCursorMatches,
  fingerprint,
  MAX_SUGGESTIONS,
  searchCursorSchema,
  searchTerms,
  sizeKey,
  toCriteria,
  type SearchCriteria,
  type SearchQuery,
} from "./search.schemas.ts";
import type { SearchHit, SearchResponse, SuggestionsResponse } from "./search.types.ts";

export interface SearchService {
  search(query: SearchQuery): Promise<SearchResponse>;
  suggest(q: string): Promise<SuggestionsResponse>;
}

const MAX_REFINEMENTS = 4;

function toHit(record: SearchHitRecord): SearchHit {
  return {
    ...toSummary(record),
    match: {
      sku: record.match.sku,
      count: record.match.count,
      price: {
        currency: "INR",
        fromPaise: record.match.minPricePaise,
        toPaise: record.match.maxPricePaise,
      },
    },
  };
}

/** The sort key of the last row of a page, tied to the search that produced it. */
function cursorAfter(record: SearchHitRecord, criteria: SearchCriteria): string {
  const common = { k: "s", f: fingerprint(criteria), id: record.id };
  switch (criteria.sort) {
    case "newest":
      return encodeCursor({ ...common, o: "newest", t: record.publishedAtMs });
    case "price-asc":
    case "price-desc":
      return encodeCursor({ ...common, o: criteria.sort, p: record.match.minPricePaise });
    case "name-asc":
      return encodeCursor({ ...common, o: "name-asc", n: record.name });
    case "relevance":
      return encodeCursor({
        ...common,
        o: "relevance",
        r: record.score ?? "0",
        t: record.publishedAtMs,
      });
  }
}

export function createSearchService(repository: SearchRepository): SearchService {
  return {
    async search(query) {
      const criteria = toCriteria(query);
      const after = decodeCursor(query.cursor, searchCursorSchema);
      assertCursorMatches(after, criteria);

      const { rows, hasMore, facets } = await repository.search({
        criteria,
        limit: query.limit,
        after,
        // Counts describe the whole search, so they are computed with its first page only.
        withFacets: after === null,
      });
      const last = rows.at(-1);

      return {
        data: rows.map(toHit),
        page: pageInfo(query.limit, hasMore, last && cursorAfter(last, criteria)),
        meta: { terms: criteria.terms, sort: criteria.sort, total: facets?.total ?? null },
        facets:
          facets === null
            ? null
            : {
                materials: facets.materials,
                constructions: facets.constructions,
                categories: facets.categories,
                collections: facets.collections,
                colors: facets.colors,
                shapes: facets.shapes,
                availability: facets.availability,
                sizes: facets.sizes.map((size) => ({ value: sizeKey(size), ...size })),
                price: facets.price === null ? null : { currency: "INR", ...facets.price },
              },
      };
    },

    async suggest(q) {
      const terms = searchTerms(q);
      const { products, refinements } = await repository.suggest({
        terms,
        productLimit: MAX_SUGGESTIONS,
        refinementLimit: MAX_REFINEMENTS,
      });
      return { data: { terms, products: products.map(toSummary), refinements } };
    },
  };
}
