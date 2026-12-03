import { Link } from "react-router";

import type { CollectionCardModel } from "~/lib/catalog/types";

import { CatalogImage } from "./CatalogImage";

/** A collection: one photograph of a piece in it, its name and a line of description. */
export function CollectionCard({
  collection,
  load = "lazy",
}: {
  collection: CollectionCardModel;
  load?: "priority" | "lazy";
}) {
  return (
    <article className="group relative has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-4 has-[a:focus-visible]:outline-oxblood">
      {collection.image === null ? null : (
        <div className="overflow-hidden bg-sand">
          <div className="transition-transform duration-700 ease-gallery motion-safe:group-hover:scale-[1.02]">
            <CatalogImage
              image={collection.image}
              alt={collection.imageAlt}
              sizes="(min-width: 48rem) 46vw, 100vw"
              load={load}
            />
          </div>
        </div>
      )}
      <h2 className="mt-5 font-serif text-h3 font-light text-espresso">
        <Link
          to={`/collections/${collection.slug}`}
          className="after:absolute after:inset-0 focus-visible:outline-none group-hover:underline group-hover:decoration-1 group-hover:underline-offset-4"
        >
          {collection.name}
        </Link>
      </h2>
      {collection.description === "" ? null : (
        <p className="mt-2 max-w-[44ch] text-small text-muted">{collection.description}</p>
      )}
    </article>
  );
}
