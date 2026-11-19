import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Form, useFetcher, useNavigate } from "react-router";

import { CatalogImage } from "~/components/catalog/CatalogImage";
import { CloseIcon, SearchIcon } from "~/components/icons/Icons";
import { MAX_QUERY_LENGTH } from "~/lib/catalog/discovery";
import type { SuggestionData } from "~/routes/search-suggestions";

/** Wait this long after the last keystroke before asking for suggestions. */
const DEBOUNCE_MS = 160;
/** Suggestions start from this many characters. */
const MIN_CHARS = 2;

const normalise = (text: string): string => text.trim().replace(/\s+/g, " ");

interface Option {
  id: string;
  href: string;
}

/**
 * Search, opened from the header.
 *
 * Without JavaScript it is a plain form that loads /shop?q=… with full results.
 * With JavaScript the field is an ARIA combobox: a few products and filters are
 * suggested as the customer types (debounced; a newer request replaces an older
 * one, and only suggestions for the current text are ever shown), arrow keys
 * move through them, Enter opens one, Escape closes the list and then the panel.
 */
export function SearchPanel() {
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fetcher = useFetcher<SuggestionData>();
  const navigate = useNavigate();
  const listboxId = useId();
  const [value, setValue] = useState("");
  const [active, setActive] = useState(-1);
  const [listOpen, setListOpen] = useState(false);

  const query = normalise(value);
  const { load } = fetcher;

  useEffect(() => {
    if (query.length < MIN_CHARS) return;
    const timer = setTimeout(() => {
      void load(`/search-suggestions?${new URLSearchParams({ q: query }).toString()}`);
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [query, load]);

  // Suggestions describe the text they were made for; anything older is never shown.
  const current = fetcher.data?.q === query ? fetcher.data : undefined;
  const products = current?.products ?? [];
  const refinements = current?.refinements ?? [];
  const options: Option[] = [
    ...products.map((product) => ({ id: `${listboxId}-p-${product.slug}`, href: product.href })),
    ...refinements.map((item) => ({ id: `${listboxId}-r-${item.key}`, href: item.href })),
  ];
  const showList = listOpen && query.length >= MIN_CHARS;
  const loading = showList && current === undefined;

  function close(): void {
    setListOpen(false);
    setActive(-1);
    if (panelRef.current?.matches(":popover-open")) panelRef.current.hidePopover();
  }

  function open(href: string): void {
    close();
    void navigate(href);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (options.length === 0) return;
      event.preventDefault();
      setListOpen(true);
      // -1 is the text field itself; the list wraps around through it.
      const last = options.length - 1;
      setActive((index) =>
        event.key === "ArrowDown"
          ? index >= last
            ? -1
            : index + 1
          : index <= -1
            ? last
            : index - 1,
      );
    } else if (event.key === "Enter" && showList && active >= 0) {
      const option = options[active];
      if (option !== undefined) {
        event.preventDefault();
        open(option.href);
      }
    } else if (event.key === "Escape") {
      // Handled here rather than left to the browser, where Escape in a search field
      // first clears its text: the first press closes the list, the next the panel.
      event.preventDefault();
      if (showList) {
        setListOpen(false);
        setActive(-1);
      } else close();
    }
  }

  const activeId = showList && active >= 0 ? options[active]?.id : undefined;

  return (
    <div
      ref={panelRef}
      id="site-search"
      popover="auto"
      role="dialog"
      aria-label="Search the collection"
      onToggle={(event) => {
        if (event.newState === "closed") {
          setListOpen(false);
          setActive(-1);
        }
      }}
      className="fixed inset-x-0 top-0 m-0 max-h-dvh w-full max-w-none overflow-y-auto border-b border-line bg-porcelain p-0 text-espresso shadow-[0_12px_40px_rgb(37_33_31/0.10)] transition-[translate,opacity,display,overlay] transition-discrete duration-300 backdrop:bg-espresso/20 starting:open:-translate-y-2 starting:open:opacity-0"
    >
      <div className="shell py-3 md:py-4">
        <Form
          method="get"
          action="/shop"
          role="search"
          onSubmit={() => {
            close();
          }}
          className="flex items-center gap-2"
        >
          <label className="flex h-12 flex-1 items-center gap-3 rounded-xs border border-line bg-paper px-3.5 focus-within:border-espresso">
            <SearchIcon className="size-5 shrink-0 text-muted" />
            <span className="sr-only">Search rugs</span>
            <input
              ref={inputRef}
              type="search"
              name="q"
              autoFocus
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="search"
              maxLength={MAX_QUERY_LENGTH}
              placeholder="Search rugs by name, material or colour"
              value={value}
              onChange={(event) => {
                setValue(event.target.value);
                setListOpen(true);
                setActive(-1);
              }}
              onKeyDown={onKeyDown}
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={showList && options.length > 0}
              aria-controls={listboxId}
              aria-activedescendant={activeId}
              className="h-full min-w-0 flex-1 bg-transparent text-body text-espresso outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
            />
          </label>
          <button
            type="submit"
            className="hidden h-12 rounded-xs bg-espresso px-5 text-small font-medium text-porcelain transition-colors hover:bg-oxblood sm:inline-flex sm:items-center"
          >
            Search
          </button>
          <button
            type="button"
            popoverTarget="site-search"
            popoverTargetAction="hide"
            aria-label="Close search"
            className="inline-flex size-11 items-center justify-center rounded-xs text-espresso hover:bg-sand/60"
          >
            <CloseIcon />
          </button>
        </Form>

        <p aria-live="polite" className="sr-only">
          {showList && current !== undefined
            ? options.length === 0
              ? "No suggestions"
              : `${options.length} suggestion${options.length === 1 ? "" : "s"}`
            : ""}
        </p>

        <div
          id={listboxId}
          role="listbox"
          aria-label="Suggestions"
          hidden={!showList || options.length === 0}
          className="mt-3 grid gap-x-10 gap-y-4 pb-2 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"
        >
          {products.length > 0 ? (
            <div role="group" aria-label="Rugs">
              <p aria-hidden="true" className="mb-1 text-label text-muted">
                Rugs
              </p>
              {/* role="none": the options belong to the group, not to a list in between. */}
              <ul role="none" className="divide-y divide-line">
                {products.map((product, index) => {
                  return (
                    <li
                      key={product.slug}
                      id={options[index]?.id}
                      role="option"
                      aria-selected={active === index}
                      onMouseDown={(event) => {
                        event.preventDefault();
                      }}
                      onClick={() => {
                        open(product.href);
                      }}
                      className="flex cursor-pointer items-center gap-3 py-2 aria-selected:bg-sand/60"
                    >
                      <span className="w-10 shrink-0">
                        <CatalogImage image={product.image} alt="" sizes="40px" compact />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-small font-medium">
                          {product.name}
                        </span>
                        <span className="block text-label text-muted">{product.priceText}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
          {refinements.length > 0 ? (
            <div role="group" aria-label="Browse by">
              <p aria-hidden="true" className="mb-1 text-label text-muted">
                Browse by
              </p>
              {/* role="none": the options belong to the group, not to a list in between. */}
              <ul role="none" className="divide-y divide-line">
                {refinements.map((item, position) => {
                  // Refinements follow the products in the keyboard order.
                  const index = products.length + position;
                  return (
                    <li
                      key={item.key}
                      id={options[index]?.id}
                      role="option"
                      aria-selected={active === index}
                      onMouseDown={(event) => {
                        event.preventDefault();
                      }}
                      onClick={() => {
                        open(item.href);
                      }}
                      className="flex min-h-11 cursor-pointer items-baseline gap-2 py-2 text-small aria-selected:bg-sand/60"
                    >
                      <span className="text-muted">{item.kind}</span>
                      <span className="font-medium">{item.label}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </div>

        {showList && current?.failed === true ? (
          <p className="mt-3 pb-2 text-small text-muted">
            Suggestions are unavailable right now. Press Enter to search.
          </p>
        ) : loading ? (
          <p className="mt-3 pb-2 text-small text-muted" aria-hidden="true">
            Searching…
          </p>
        ) : showList && current !== undefined && options.length === 0 ? (
          <p className="mt-3 pb-2 text-small text-muted">
            No quick matches for “{query}”. Press Enter to search everything.
          </p>
        ) : null}
      </div>
    </div>
  );
}
