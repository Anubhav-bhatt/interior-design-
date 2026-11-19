import { Link } from "react-router";

import { ArrowIcon } from "~/components/icons/Icons";
import type { CollectionSummary } from "~/lib/catalog/types";

/** A collection as one compact row: its name and a line of description. The row is the link. */
export function CollectionCard({
  collection,
  heading: Heading = "h2",
}: {
  collection: CollectionSummary;
  heading?: "h2" | "h3";
}) {
  return (
    <article className="group relative flex items-center justify-between gap-6 border-b border-line py-5 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-oxblood">
      <div className="min-w-0 space-y-1">
        <Heading className="font-serif text-heading text-espresso">
          <Link
            to={`/collections/${collection.slug}`}
            className="after:absolute after:inset-0 focus-visible:outline-none group-hover:text-oxblood"
          >
            {collection.name}
          </Link>
        </Heading>
        {collection.description === "" ? null : (
          <p className="line-clamp-2 max-w-prose text-small text-muted">{collection.description}</p>
        )}
      </div>
      <ArrowIcon className="size-4 shrink-0 text-muted transition-transform duration-300 group-hover:translate-x-1 group-hover:text-oxblood" />
    </article>
  );
}
