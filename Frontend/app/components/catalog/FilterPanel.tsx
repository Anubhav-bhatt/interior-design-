import { useEffect, useRef, type SyntheticEvent } from "react";
import { Form, Link, useNavigate } from "react-router";

import { CloseIcon } from "~/components/icons/Icons";
import {
  discoveryHref,
  FILTER_LABEL,
  LIST_FILTERS,
  priceLabel,
  sizeLabel,
  valueLabel,
  withoutFilters,
  type DiscoveryState,
  type LabelLookup,
  type ListFilter,
} from "~/lib/catalog/discovery";
import { formatInr } from "~/lib/catalog/format";
import type { Facets } from "~/lib/catalog/schemas.server";

/** Sizes offered at once. */
const MAX_SIZES = 16;

export const FILTER_PANEL_ID = "shop-filters";

interface Option {
  value: string;
  label: string;
  count: number;
}

const FACET_KEY: Record<ListFilter, keyof Omit<Facets, "price">> = {
  category: "categories",
  collection: "collections",
  material: "materials",
  construction: "constructions",
  color: "colors",
  size: "sizes",
  shape: "shapes",
  availability: "availability",
};

/** The names the catalogue gives its own values, for chips and options. */
export function labelLookup(facets: Facets | null): LabelLookup {
  if (facets === null) return {};
  const lookup: LabelLookup = {};
  for (const key of ["category", "collection", "material"] as const) {
    lookup[key] = new Map(
      facets[FACET_KEY[key]].flatMap((facet) =>
        "label" in facet && facet.label !== null ? [[facet.value, facet.label] as const] : [],
      ),
    );
  }
  return lookup;
}

/** A facet's choices: those with matches, plus any already chosen (so they can be undone). */
function optionsFor(
  key: ListFilter,
  state: DiscoveryState,
  facets: Facets,
  names: LabelLookup,
): Option[] {
  const listed = facets[FACET_KEY[key]].map((facet) => ({
    value: facet.value,
    label: key === "size" ? sizeLabel(facet.value) : valueLabel(key, facet.value, names),
    count: facet.count,
  }));
  const known = new Set(listed.map((option) => option.value));
  const chosen = state.filters[key]
    .filter((value) => !known.has(value))
    .map((value) => ({ value, label: valueLabel(key, value, names), count: 0 }));
  return [
    ...listed.filter((option) => option.count > 0 || state.filters[key].includes(option.value)),
    ...chosen,
  ];
}

/** Reads the drawer's form into a state, keeping the search words and order. */
function stateFrom(form: HTMLFormElement, current: DiscoveryState): DiscoveryState {
  const data = new FormData(form);
  const rupees = (name: string): number | null => {
    const entry = data.get(name);
    const raw = (typeof entry === "string" ? entry : "").replace(/[^\d]/g, "");
    return raw === "" ? null : Math.min(Number(raw), 1_000_000_000);
  };
  let minPrice = rupees("min_price");
  let maxPrice = rupees("max_price");
  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice)
    [minPrice, maxPrice] = [maxPrice, minPrice];
  const filters = { ...current.filters };
  for (const key of LIST_FILTERS) filters[key] = data.getAll(key).map(String).sort();
  return { ...current, filters, minPrice, maxPrice };
}

interface FilterPanelProps {
  path: string;
  state: DiscoveryState;
  facets: Facets;
  total: number | null;
}

/**
 * The filter drawer: a native popover holding an ordinary GET form.
 *
 * Without JavaScript, "Show results" submits the form. With JavaScript each
 * choice applies at once (the counts and results behind the drawer update), the
 * first change of a visit to the drawer adds a history entry and later ones
 * replace it, so Back returns to the page as it was before the drawer opened.
 * Prices apply when the field is left or Enter is pressed, not on every keystroke.
 */
export function FilterPanel({ path, state, facets, total }: FilterPanelProps) {
  const navigate = useNavigate();
  const panel = useRef<HTMLDivElement>(null);
  const changedThisVisit = useRef(false);
  const names = labelLookup(facets);
  const form = useRef<HTMLFormElement>(null);
  const stateHref = discoveryHref(path, state);

  // The URL can change without this form (a chip removed, Back pressed). Bring the
  // fields in line in place, rather than re-creating them, so keyboard focus stays put.
  useEffect(() => {
    const element = form.current;
    if (element === null) return;
    for (const input of element.querySelectorAll<HTMLInputElement>("input[type=checkbox]")) {
      if (!(LIST_FILTERS as readonly string[]).includes(input.name)) continue;
      input.checked = state.filters[input.name as ListFilter].includes(input.value);
    }
    for (const name of ["min_price", "max_price"] as const) {
      const input = element.elements.namedItem(name);
      const value = name === "min_price" ? state.minPrice : state.maxPrice;
      if (input instanceof HTMLInputElement && document.activeElement !== input) {
        input.value = value === null ? "" : String(value);
      }
    }
    // stateHref identifies the state exactly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stateHref]);

  function apply(form: HTMLFormElement): void {
    const next = stateFrom(form, state);
    const href = discoveryHref(path, next);
    if (href === discoveryHref(path, state)) return;
    void navigate(href, { replace: changedThisVisit.current, preventScrollReset: true });
    changedThisVisit.current = true;
  }

  function onSubmit(event: SyntheticEvent<HTMLFormElement, SubmitEvent>): void {
    event.preventDefault();
    apply(event.currentTarget);
    panel.current?.hidePopover();
  }

  const groups = LIST_FILTERS.map((key) => ({
    key,
    options: optionsFor(key, state, facets, names),
  })).filter(
    (group) =>
      group.options.length > 0 &&
      // A very long list of sizes helps nobody; it appears once a category has shortened it.
      (group.options.length <= MAX_SIZES || group.key !== "size" || state.filters.size.length > 0),
  );
  const price = facets.price;

  return (
    <div
      ref={panel}
      id={FILTER_PANEL_ID}
      popover="auto"
      role="dialog"
      aria-labelledby="filters-title"
      onToggle={(event) => {
        if (event.newState === "open") changedThisVisit.current = false;
      }}
      className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-[min(24rem,100vw)] flex-col border-l border-line bg-porcelain p-0 text-espresso shadow-[0_0_40px_rgb(37_33_31/0.12)] transition-[translate,opacity,display,overlay] transition-discrete duration-300 backdrop:bg-espresso/25 open:flex starting:open:translate-x-4 starting:open:opacity-0"
    >
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-line pr-2 pl-5">
        <p id="filters-title" className="text-body font-medium">
          Filters
        </p>
        <button
          type="button"
          popoverTarget={FILTER_PANEL_ID}
          popoverTargetAction="hide"
          aria-label="Close filters"
          autoFocus
          className="inline-flex size-11 items-center justify-center rounded-xs hover:bg-sand/60"
        >
          <CloseIcon />
        </button>
      </div>

      <Form
        ref={form}
        method="get"
        action={path}
        onSubmit={onSubmit}
        onChange={(event) => {
          const target: EventTarget = event.target;
          if (target instanceof HTMLInputElement && target.type === "checkbox") {
            apply(event.currentTarget);
          }
        }}
        className="flex min-h-0 flex-1 flex-col"
      >
        {state.q === "" ? null : <input type="hidden" name="q" value={state.q} />}
        {state.sort === null ? null : <input type="hidden" name="sort" value={state.sort} />}

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6">
          {groups.map(({ key, options }) => (
            <fieldset key={key} className="border-b border-line py-4">
              <legend className="float-left mb-2 w-full text-small font-medium">
                {FILTER_LABEL[key]}
              </legend>
              <ul className="clear-left space-y-0.5">
                {options.map((option) => (
                  <li key={option.value}>
                    <label className="flex min-h-10 cursor-pointer items-center gap-3 text-small">
                      <input
                        type="checkbox"
                        name={key}
                        value={option.value}
                        defaultChecked={state.filters[key].includes(option.value)}
                        className="size-4.5 shrink-0 accent-espresso"
                      />
                      <span className="flex-1">{option.label}</span>
                      <span className="text-label text-muted tabular-nums">{option.count}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          ))}

          <fieldset className="py-4">
            <legend className="float-left mb-2 w-full text-small font-medium">Price (₹)</legend>
            <div className="clear-left grid grid-cols-2 gap-3">
              {(["min_price", "max_price"] as const).map((name) => (
                <label key={name} className="space-y-1 text-label text-muted">
                  <span>{name === "min_price" ? "Minimum" : "Maximum"}</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    name={name}
                    autoComplete="off"
                    maxLength={10}
                    defaultValue={(name === "min_price" ? state.minPrice : state.maxPrice) ?? ""}
                    placeholder={
                      price === null
                        ? ""
                        : formatInr(name === "min_price" ? price.minPaise : price.maxPaise).replace(
                            "₹",
                            "",
                          )
                    }
                    onBlur={(event) => {
                      if (event.currentTarget.form !== null) apply(event.currentTarget.form);
                    }}
                    className="block h-10 w-full rounded-xs border border-line bg-paper px-3 text-small text-espresso placeholder:text-muted/70 focus:border-espresso focus:outline-none"
                  />
                </label>
              ))}
            </div>
            {price === null ? null : (
              <p className="mt-2 text-label text-muted">
                Pieces here range from{" "}
                {priceLabel(Math.floor(price.minPaise / 100), Math.ceil(price.maxPaise / 100))}.
              </p>
            )}
          </fieldset>
        </div>

        <div className="flex shrink-0 items-center justify-between gap-4 border-t border-line px-5 py-3">
          <Link
            to={discoveryHref(path, withoutFilters(state))}
            preventScrollReset
            className="text-small font-medium text-espresso underline underline-offset-4"
          >
            Clear all
          </Link>
          <button
            type="submit"
            className="inline-flex h-11 items-center rounded-xs bg-espresso px-5 text-small font-medium text-porcelain transition-colors hover:bg-oxblood"
          >
            {total === null ? "Show results" : `Show ${total} ${total === 1 ? "piece" : "pieces"}`}
          </button>
        </div>
      </Form>
    </div>
  );
}
