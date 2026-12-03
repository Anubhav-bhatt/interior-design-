import { Link } from "react-router";

import { discoveryHref, emptyState, type DiscoveryState } from "~/lib/catalog/discovery";
import type { Facets } from "~/lib/catalog/schemas.server";

const linkClass =
  "inline-flex min-h-11 items-center text-small whitespace-nowrap text-muted transition-colors hover:text-espresso aria-[current=page]:text-espresso aria-[current=page]:underline aria-[current=page]:decoration-1 aria-[current=page]:underline-offset-8";

/**
 * The shop's categories as one line of text, in the catalogue's order. It
 * scrolls sideways on phones. Nothing is drawn when there is only one to show.
 */
export function CategoryNav({
  path,
  state,
  facets,
}: {
  path: string;
  state: DiscoveryState;
  facets: Facets | null;
}) {
  const categories = facets?.categories ?? [];
  if (categories.length < 2) return null;
  const chosen = state.filters.category;
  const current = chosen.length === 1 ? chosen[0] : null;
  const to = (category: string | null): string => {
    const blank = emptyState();
    return discoveryHref(path, {
      ...blank,
      filters: { ...blank.filters, category: category === null ? [] : [category] },
    });
  };
  return (
    <nav
      aria-label="Categories"
      className="-mx-gutter overflow-x-auto px-gutter [scrollbar-width:none]"
    >
      <ul className="flex gap-x-7 md:gap-x-9">
        <li>
          <Link
            to={to(null)}
            aria-current={chosen.length === 0 ? "page" : undefined}
            className={linkClass}
          >
            All
          </Link>
        </li>
        {categories.map((category) => (
          <li key={category.value}>
            <Link
              to={to(category.value)}
              preventScrollReset
              aria-current={current === category.value ? "page" : undefined}
              className={linkClass}
            >
              {category.label ?? category.value}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
