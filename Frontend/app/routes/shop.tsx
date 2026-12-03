import { Link, useLoaderData, useNavigation } from "react-router";

import { CategoryNav } from "~/components/catalog/CategoryNav";
import { DemonstrationNotice } from "~/components/catalog/DemonstrationNotice";
import { DiscoveryToolbar } from "~/components/catalog/DiscoveryToolbar";
import { EmptyState } from "~/components/catalog/EmptyState";
import { FilterPanel } from "~/components/catalog/FilterPanel";
import { PageHeader } from "~/components/catalog/PageHeader";
import { ProductList } from "~/components/catalog/ProductList";
import { accumulate } from "~/lib/catalog/accumulate";
import {
  CatalogError,
  catalogFor,
  MAX_SEARCH_CURSOR,
  readCursor,
} from "~/lib/catalog/client.server";
import { anyDemonstration } from "~/lib/catalog/demonstration";
import {
  discoveryHref,
  discoveryParams,
  filterCount,
  hasVariantFilters,
  LIST_FILTERS,
  parseDiscovery,
  withoutFilters,
  type DiscoveryIssue,
  type DiscoveryState,
  type ListFilter,
} from "~/lib/catalog/discovery";
import { failAsResponse, toCardModel, toMatchedCardModel } from "~/lib/catalog/loaders.server";
import type { Facets, SearchResponse } from "~/lib/catalog/schemas.server";
import type { ProductPage } from "~/lib/catalog/types";
import { priceFontPreload } from "~/lib/fonts";
import { originFrom, pageMeta } from "~/lib/seo";

import type { Route } from "./+types/shop";

export const links: Route.LinksFunction = () => [priceFontPreload];

const PATH = "/shop";

export interface Discovery {
  state: DiscoveryState;
  /** Parts of the link that were not applied, for one explanatory notice. */
  issues: DiscoveryIssue[];
  /** Products matching the whole search; null on a continuation page opened directly. */
  total: number | null;
  facets: Facets | null;
}

export type ShopData = ProductPage & { discovery: Discovery };

/** Leaves out whatever the API rejected (say, a colour it does not know), keeping the rest. */
function withoutRejected(state: DiscoveryState, fields: readonly string[]): DiscoveryState | null {
  const next: DiscoveryState = { ...state, filters: { ...state.filters } };
  for (const field of fields.map((path) => path.split(".")[0] ?? "")) {
    if ((LIST_FILTERS as readonly string[]).includes(field)) next.filters[field as ListFilter] = [];
    else if (field === "min_price" || field === "max_price") {
      next.minPrice = null;
      next.maxPrice = null;
    } else if (field === "q") next.q = "";
    else if (field === "sort") next.sort = null;
    else return null;
  }
  return next;
}

/**
 * One page of matching products, with counts for every filter, from a single
 * search request. The URL is parsed leniently: malformed parts are left out and
 * the customer is told, so a mistyped or outdated link still shows pieces.
 */
export async function loader({ request }: Route.LoaderArgs): Promise<ShopData> {
  try {
    const catalog = catalogFor(request);
    const cursor = readCursor(request, MAX_SEARCH_CURSOR);
    const parsed = parseDiscovery(new URL(request.url).searchParams);
    let { state } = parsed;
    const issues = [...parsed.issues];

    let page: SearchResponse;
    try {
      page = await catalog.search(discoveryParams(state, cursor));
    } catch (error) {
      const retry =
        error instanceof CatalogError && error.kind === "invalid-request" && cursor === null
          ? withoutRejected(state, error.fields)
          : null;
      if (retry === null) throw error;
      state = retry;
      issues.push("unrecognised");
      page = await catalog.search(discoveryParams(state));
    }

    const throughVariant = hasVariantFilters(state);
    return {
      products: page.data.map((hit) =>
        throughVariant ? toMatchedCardModel(hit, hit.match) : toCardModel(hit),
      ),
      cursor,
      nextCursor: page.page.nextCursor,
      fromStart: cursor === null,
      discovery: {
        state,
        issues: [...new Set(issues)],
        total: page.meta.total,
        facets: page.facets,
      },
    };
  } catch (error) {
    failAsResponse(error);
  }
}

/** Counts and totals of the first page, kept for the pages "Load more" appends. */
const heldDiscovery = new Map<string, Pick<Discovery, "total" | "facets">>();

/** In the browser, "Load more" appends the next page to the pages already shown. */
export async function clientLoader({ serverLoader }: Route.ClientLoaderArgs): Promise<ShopData> {
  const page = await serverLoader();
  const listKey = `shop?${discoveryParams(page.discovery.state).toString()}`;
  const list = accumulate(listKey, {
    items: page.products,
    cursor: page.cursor,
    nextCursor: page.nextCursor,
  });
  if (page.discovery.facets !== null) {
    heldDiscovery.set(listKey, { total: page.discovery.total, facets: page.discovery.facets });
  }
  const held = page.discovery.facets === null ? heldDiscovery.get(listKey) : undefined;
  return {
    ...page,
    products: list.items,
    fromStart: list.fromStart,
    discovery: held === undefined ? page.discovery : { ...page.discovery, ...held },
  };
}
// Run on first load too, so the server-rendered page becomes the start of the list.
clientLoader.hydrate = true as const;

/*
 * Indexing: /shop itself is the one indexable listing. Any search, filter,
 * order or cursor makes a view of it, not a new page: such URLs are
 * "noindex, follow" with /shop as canonical, so crawlers still reach every
 * product through the links without indexing thousands of combinations.
 */
export const meta: Route.MetaFunction = ({ loaderData, matches }) => {
  const state = loaderData.discovery.state;
  const parameterised = loaderData.cursor !== null || discoveryParams(state).toString() !== "";
  return pageMeta({
    title: state.q === "" ? "Shop" : `Search: ${state.q}`,
    description:
      "Furniture, lighting, rugs, objects, textiles and art, with sizes, prices in rupees and availability.",
    origin: originFrom(matches),
    path: PATH,
    // A shop of demonstration pieces is not a shop to index.
    noIndex: parameterised || anyDemonstration(loaderData.products),
  });
};

const linkClass = "font-medium text-espresso underline underline-offset-4 hover:text-oxblood";

function NoResults({ state }: { state: DiscoveryState }) {
  if (filterCount(state) > 0) {
    return (
      <EmptyState title="No pieces match these filters.">
        <p>Remove a filter above, or start again with all of them cleared.</p>
        <p>
          <Link to={discoveryHref(PATH, withoutFilters(state))} className={linkClass}>
            Clear all filters
          </Link>
        </p>
      </EmptyState>
    );
  }
  return (
    <EmptyState title={`No pieces match “${state.q}”.`}>
      <p>Try fewer or different words, such as a material, a colour or a size.</p>
      <p>
        <Link to={PATH} className={linkClass}>
          Browse the shop
        </Link>
      </p>
    </EmptyState>
  );
}

export default function Shop() {
  const { products, nextCursor, fromStart, discovery } = useLoaderData<ShopData>();
  const { state, issues, total, facets } = discovery;
  const navigation = useNavigation();
  const searching = state.q !== "";
  const narrowed = searching || filterCount(state) > 0;
  // Filters and sorting reload this page; dim the grid until the new results arrive.
  const updating =
    navigation.state === "loading" &&
    navigation.location.pathname === PATH &&
    !new URLSearchParams(navigation.location.search).has("cursor");

  return (
    <>
      <PageHeader
        title={searching ? `Results for “${state.q}”` : "Shop"}
        // On phones the count sits beside the title; from tablet width it is in the toolbar.
        aside={
          total === null ? undefined : (
            <p aria-hidden="true" className="text-small text-muted sm:hidden">
              {total} {total === 1 ? "piece" : "pieces"}
            </p>
          )
        }
      />

      <div className="shell pb-section">
        {issues.length === 0 ? null : (
          <p
            role="status"
            className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xs border-l-2 border-oxblood bg-paper px-4 py-3 text-small text-espresso"
          >
            {issues.includes("query-too-long")
              ? `Searches are limited to 100 characters, so this one was not run.`
              : issues.includes("query-without-words")
                ? "A search needs at least one letter or number."
                : "Part of this link was not recognised and has been left out."}
            <Link to={PATH} className={linkClass}>
              Start again
            </Link>
          </p>
        )}

        {products.length === 0 && !narrowed && fromStart ? (
          <EmptyState title="The collection is being prepared.">
            <p>There are no pieces to show yet. When the first are ready, they will appear here.</p>
            <p>
              <Link to="/studio" className={linkClass}>
                Read about the studio
              </Link>
            </p>
          </EmptyState>
        ) : (
          <>
            {searching ? null : <CategoryNav path={PATH} state={state} facets={facets} />}
            <DiscoveryToolbar path={PATH} state={state} facets={facets} total={total} />
            {facets === null ? null : (
              <FilterPanel path={PATH} state={state} facets={facets} total={total} />
            )}
            <div
              aria-busy={updating}
              className={`pt-8 transition-opacity duration-200 md:pt-12 ${updating ? "opacity-50" : ""}`}
            >
              {products.length === 0 ? (
                <NoResults state={state} />
              ) : (
                <ProductList
                  products={products}
                  nextHref={nextCursor === null ? null : discoveryHref(PATH, state, nextCursor)}
                  fromStart={fromStart}
                  startHref={discoveryHref(PATH, state)}
                  path={PATH}
                />
              )}
            </div>
            {anyDemonstration(products) ? <DemonstrationNotice className="mt-12" /> : null}
          </>
        )}
      </div>
    </>
  );
}
