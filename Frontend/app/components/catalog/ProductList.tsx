import { useEffect, useRef } from "react";
import { Link, useNavigation } from "react-router";

import type { ProductCardModel } from "~/lib/catalog/types";

import { ProductCard } from "./ProductCard";

interface ProductListProps {
  products: ProductCardModel[];
  /** Link to the following page; null when everything has been shown. */
  nextHref: string | null;
  /** False when a later page was opened directly, without the pages before it. */
  fromStart: boolean;
  /** The first page of this same list, keeping any filters. */
  startHref: string;
  /** Path of this list, for example "/shop". */
  path: string;
}

/**
 * Cards loaded eagerly: the first row on a phone. On wider layouts the rest of
 * the first row is lazy, but lazy images already in view load straight after
 * layout, so nothing visible waits; on phones they no longer compete with the
 * first photograph for bandwidth.
 */
const EAGER_CARDS = 2;

/**
 * The first photograph in the first row is usually the largest thing on screen,
 * so it alone is fetched at high priority (a card without a photograph shows a
 * placeholder and needs nothing fetched). The other card in a phone's first row
 * loads at once without competing with it; everything else loads lazily.
 */
function loadFor(
  index: number,
  priorityIndex: number,
  fromStart: boolean,
): "priority" | "eager" | "lazy" {
  if (!fromStart || index >= EAGER_CARDS) return "lazy";
  return index === priorityIndex ? "priority" : "eager";
}

/**
 * A product grid with "Load more".
 *
 * "Load more" is a real link to the next page of the cursor-paginated list.
 * Without JavaScript (and for crawlers) it opens that page. With JavaScript it
 * appends the page in place, replaces the URL rather than adding history, and
 * leaves the scroll position alone, so the back button still returns to
 * wherever the customer came from.
 */
export function ProductList({ products, nextHref, fromStart, startHref, path }: ProductListProps) {
  const list = useRef<HTMLUListElement>(null);
  const shown = useRef(products.length);
  const navigation = useNavigation();
  const priorityIndex = products.findIndex((product) => product.image !== null);
  const loadingMore =
    navigation.state === "loading" &&
    navigation.location.pathname === path &&
    navigation.location.search.includes("cursor=");

  // After more products are appended, move focus to the first new one, so
  // keyboard and screen-reader users continue from where the list grew.
  useEffect(() => {
    const previous = shown.current;
    shown.current = products.length;
    if (products.length > previous && previous > 0) {
      const item = list.current?.children[previous];
      const link = item?.querySelector<HTMLAnchorElement>("article a");
      link?.focus({ preventScroll: true });
      // Safari does not focus links programmatically unless "Tab to links" is on;
      // fall back to the list item so focus still lands on the first new piece.
      if (item instanceof HTMLElement && document.activeElement !== link) {
        item.tabIndex = -1;
        item.focus({ preventScroll: true });
      }
    }
  }, [products.length]);

  return (
    <div>
      {fromStart ? null : (
        <p className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-xs bg-paper px-4 py-3 text-small text-muted">
          You are part-way through this list.{" "}
          <Link to={startHref} className="font-medium text-espresso underline underline-offset-4">
            Start from the beginning
          </Link>
        </p>
      )}

      <ul
        ref={list}
        className="grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-4 md:grid-cols-3 md:gap-x-6 md:gap-y-10 xl:grid-cols-4 xl:gap-x-8 xl:gap-y-12"
      >
        {products.map((product, index) => (
          <li key={product.id}>
            <ProductCard product={product} load={loadFor(index, priorityIndex, fromStart)} />
          </li>
        ))}
      </ul>

      <div className="mt-12 flex flex-col items-center gap-4 md:mt-16">
        <p role="status" className="text-label text-muted">
          {loadingMore
            ? "Loading more pieces"
            : `${products.length} ${products.length === 1 ? "piece" : "pieces"} shown`}
        </p>
        {nextHref === null ? null : (
          <Link
            to={nextHref}
            replace
            preventScrollReset
            aria-busy={loadingMore}
            className="inline-flex h-11 min-w-48 items-center justify-center rounded-xs border border-espresso px-6 text-small font-medium text-espresso transition-colors duration-300 hover:bg-espresso hover:text-porcelain aria-busy:pointer-events-none aria-busy:opacity-60"
          >
            {loadingMore ? "Loading…" : "Load more pieces"}
          </Link>
        )}
      </div>
    </div>
  );
}
