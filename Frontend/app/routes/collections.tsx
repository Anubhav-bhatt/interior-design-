import { Link, useLoaderData } from "react-router";

import { CollectionCard } from "~/components/catalog/CollectionCard";
import { DemonstrationNotice } from "~/components/catalog/DemonstrationNotice";
import { EmptyState } from "~/components/catalog/EmptyState";
import { PageHeader } from "~/components/catalog/PageHeader";
import { catalogFor, readCursor } from "~/lib/catalog/client.server";
import { anyDemonstration } from "~/lib/catalog/demonstration";
import { failAsResponse, toCollectionCardModel } from "~/lib/catalog/loaders.server";
import { originFrom, pageMeta } from "~/lib/seo";

import type { Route } from "./+types/collections";

export async function loader({ request }: Route.LoaderArgs) {
  try {
    const cursor = readCursor(request);
    const page = await catalogFor(request).listCollections(cursor);
    return {
      collections: page.data.map(toCollectionCardModel),
      cursor,
      nextCursor: page.page.nextCursor,
    };
  } catch (error) {
    failAsResponse(error);
  }
}

export const meta: Route.MetaFunction = ({ loaderData, matches }) => {
  return pageMeta({
    title: "Collections",
    description: "Pieces grouped into collections, each gathered around a single idea.",
    origin: originFrom(matches),
    path: "/collections",
    noIndex: loaderData.cursor !== null || anyDemonstration(loaderData.collections),
  });
};

export default function Collections() {
  const { collections, cursor, nextCursor } = useLoaderData<typeof loader>();

  return (
    <>
      <PageHeader title="Collections">
        <p>Pieces gathered around a room, a mood or a form.</p>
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
                Browse the shop
              </Link>
            </p>
          </EmptyState>
        ) : (
          <ul className="grid gap-x-8 gap-y-14 pt-4 md:grid-cols-2 md:gap-y-20">
            {collections.map((collection, index) => (
              <li key={collection.id} className={index % 2 === 1 ? "md:mt-24" : undefined}>
                <CollectionCard collection={collection} load={index === 0 ? "priority" : "lazy"} />
              </li>
            ))}
          </ul>
        )}

        {anyDemonstration(collections) ? <DemonstrationNotice className="mt-14" /> : null}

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
