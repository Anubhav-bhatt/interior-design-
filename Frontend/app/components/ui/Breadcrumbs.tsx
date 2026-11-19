import { Link } from "react-router";

import type { Crumb } from "~/lib/seo";

/** One compact line. The current page is the last crumb and is not a link. */
export function Breadcrumbs({
  crumbs,
  className = "",
}: {
  crumbs: readonly Crumb[];
  className?: string;
}) {
  return (
    <nav aria-label="Breadcrumb" className={className}>
      <ol className="flex min-w-0 items-center gap-2 text-label text-muted">
        {crumbs.map((crumb, index) => {
          const last = index === crumbs.length - 1;
          return (
            <li
              key={crumb.path}
              className={`flex items-center gap-2 ${last ? "min-w-0" : "shrink-0"}`}
            >
              {index === 0 ? null : <span aria-hidden="true">/</span>}
              {last ? (
                <span aria-current="page" className="truncate text-espresso">
                  {crumb.name}
                </span>
              ) : (
                <Link
                  to={crumb.path}
                  className="underline-offset-4 hover:text-espresso hover:underline"
                >
                  {crumb.name}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
