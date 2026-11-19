import { Link, useLoaderData } from "react-router";

import { CollectionCard } from "~/components/catalog/CollectionCard";
import { EmptyState } from "~/components/catalog/EmptyState";
import { PageHeader } from "~/components/catalog/PageHeader";
import { catalogFor, readCursor } from "~/lib/catalog/client.server";
import { failAsResponse } from "~/lib/catalog/loaders.server";
import { originFrom, pageMeta } from "~/lib/seo";

import type { Route } from "./+types/collections";

export async function loader({ request }: Route.LoaderArgs) {
  try {
    const cursor = readCursor(request);
    const page = await catalogFor(request).listCollections(cursor);
    return { collections: page.data, cursor, nextCursor: page.page.nextCursor };
  } catch (error) {
    failAsResponse(error);
  }
}

export const meta: Route.MetaFunction = ({ loaderData, matches }) => {
  return pageMeta({
    title: "Collections",
    description: "Rugs grouped into collections, each gathered around a single idea.",
    origin: originFrom(matches),
    path: "/collections",
    noIndex: loaderData.cursor !== null,
  });
};

export default function Collections() {
  const { collections, cursor, nextCursor } = useLoaderData<typeof loader>();

  return (
    <>
      <PageHeader title="Collections">
        <p>Pieces gathered by material, mood or way of making.</p>
      </PageHeader>
      <div className="shell pb-section">
        {collections.length === 0 ? (
          <EmptyState title="No collections have been published yet.">
            <p>Collections will appear here as they are released.</p>
            <p>
              <Link
                to="/shop"
                className="font-medium text-espresso underline underline-offset-4 hover:text-oxblood"
              >
                Browse all rugs
              </Link>
            </p>
          </EmptyState>
        ) : (
          <ul className="border-t border-line">
            {collections.map((collection) => (
              <li key={collection.id}>
                <CollectionCard collection={collection} />
              </li>
            ))}
          </ul>
        )}

        {cursor === null && nextCursor === null ? null : (
          <p className="mt-10 flex flex-wrap gap-x-8 gap-y-2 text-small">
            {cursor === null ? null : (
              <Link
                to="/collections"
                className="font-medium text-espresso underline underline-offset-4 hover:text-oxblood"
              >
                Back to the first collections
              </Link>
            )}
            {nextCursor === null ? null : (
              <Link
                to={`/collections?cursor=${nextCursor}`}
                className="font-medium text-espresso underline underline-offset-4 hover:text-oxblood"
              >
                More collections
              </Link>
            )}
          </p>
        )}
      </div>
    </>
  );
}
