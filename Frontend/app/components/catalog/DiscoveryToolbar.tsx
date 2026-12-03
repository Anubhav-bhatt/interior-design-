import { Form, Link, useNavigate } from "react-router";

import { CloseIcon, FilterIcon } from "~/components/icons/Icons";
import {
  chipsFor,
  discoveryHref,
  discoveryParams,
  effectiveSort,
  filterCount,
  SORT_LABEL,
  withoutFilters,
  type DiscoveryState,
  type Sort,
} from "~/lib/catalog/discovery";
import type { Facets } from "~/lib/catalog/schemas.server";

import { FILTER_PANEL_ID, labelLookup } from "./FilterPanel";

interface DiscoveryToolbarProps {
  path: string;
  state: DiscoveryState;
  facets: Facets | null;
  total: number | null;
}

/**
 * One slim row above the grid: how many pieces match, Filter and Sort. Chosen
 * filters follow as removable chips on a single line that scrolls sideways on
 * phones, so they never push the products down the screen.
 */
export function DiscoveryToolbar({ path, state, facets, total }: DiscoveryToolbarProps) {
  const navigate = useNavigate();
  const sort = effectiveSort(state);
  const sorts: Sort[] =
    state.q === ""
      ? ["newest", "price-asc", "price-desc", "name-asc"]
      : ["relevance", "newest", "price-asc", "price-desc", "name-asc"];
  const chosen = filterCount(state);
  const chips = chipsFor(path, state, labelLookup(facets));

  // The sort form keeps everything else as hidden fields, so it also works without JavaScript.
  const kept = [...discoveryParams({ ...state, sort: null })];

  return (
    <div className="border-y border-line">
      <div className="flex min-h-14 items-center justify-between gap-3">
        {/* On phones the count sits under the page title instead; here it stays for screen readers. */}
        <p className="sr-only text-small text-muted sm:not-sr-only" aria-live="polite">
          {total === null ? null : `${total} ${total === 1 ? "piece" : "pieces"}`}
        </p>
        <div className="flex items-center gap-2">
          {facets === null ? null : (
            <button
              type="button"
              popoverTarget={FILTER_PANEL_ID}
              className="inline-flex h-10 items-center gap-2 rounded-xs border border-line bg-paper px-3.5 text-small font-medium text-espresso transition-colors hover:border-espresso"
            >
              <FilterIcon />
              Filter
              {chosen === 0 ? null : (
                <span className="inline-flex size-5 items-center justify-center rounded-full bg-espresso text-label text-porcelain">
                  {chosen}
                  <span className="sr-only"> chosen</span>
                </span>
              )}
            </button>
          )}
          <Form method="get" action={path} className="flex items-center">
            {kept.map(([name, value]) => (
              <input key={`${name}=${value}`} type="hidden" name={name} value={value} />
            ))}
            <label className="relative inline-flex h-10 items-center rounded-xs border border-line bg-paper text-small font-medium text-espresso transition-colors focus-within:border-espresso hover:border-espresso">
              <span className="sr-only">Sort by</span>
              <select
                name="sort"
                value={sort}
                onChange={(event) => {
                  void navigate(
                    discoveryHref(path, { ...state, sort: event.target.value as Sort }),
                    {
                      preventScrollReset: true,
                    },
                  );
                }}
                className="h-full max-w-40 appearance-none truncate bg-transparent pr-8 pl-3.5 outline-none sm:max-w-none"
              >
                {sorts.map((value) => (
                  <option key={value} value={value}>
                    {SORT_LABEL[value]}
                  </option>
                ))}
              </select>
              <svg
                aria-hidden="true"
                viewBox="0 0 12 12"
                className="pointer-events-none absolute right-3 size-3 fill-none stroke-current"
              >
                <path d="m2.5 4.5 3.5 3.5 3.5-3.5" strokeWidth="1.4" />
              </svg>
            </label>
            <noscript>
              <button
                type="submit"
                className="ml-2 h-10 rounded-xs bg-espresso px-3 text-small text-porcelain"
              >
                Apply
              </button>
            </noscript>
          </Form>
        </div>
      </div>

      {chips.length === 0 ? null : (
        <div className="-mx-gutter flex items-center gap-2 overflow-x-auto px-gutter pb-3 [scrollbar-width:none]">
          <ul className="flex shrink-0 items-center gap-2" aria-label="Chosen filters">
            {chips.map((chip) => (
              <li key={chip.key}>
                <Link
                  to={chip.href}
                  preventScrollReset
                  aria-label={`Remove filter: ${chip.label}`}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-paper pr-2 pl-3 text-label whitespace-nowrap text-espresso transition-colors hover:border-espresso"
                >
                  {chip.label}
                  <CloseIcon className="size-3.5 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
          <Link
            to={discoveryHref(path, withoutFilters(state))}
            preventScrollReset
            className="shrink-0 px-2 text-label font-medium whitespace-nowrap text-espresso underline underline-offset-4"
          >
            Clear all
          </Link>
        </div>
      )}
    </div>
  );
}
