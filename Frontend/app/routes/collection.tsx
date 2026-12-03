import { Link, useLoaderData } from "react-router";

import { DemonstrationNotice } from "~/components/catalog/DemonstrationNotice";
import { EmptyState } from "~/components/catalog/EmptyState";
import { PageHeader } from "~/components/catalog/PageHeader";
import { ProductList } from "~/components/catalog/ProductList";
import { Breadcrumbs } from "~/components/ui/Breadcrumbs";
import { accumulate } from "~/lib/catalog/accumulate";
import { catalogFor, readCursor } from "~/lib/catalog/client.server";
import { isDemonstration } from "~/lib/catalog/demonstration";
import { summarise } from "~/lib/catalog/format";
import { failAsResponse, toCardModel } from "~/lib/catalog/loaders.server";
import { priceFontPreload } from "~/lib/fonts";
import { breadcrumbStructuredData, originFrom, pageMeta, type Crumb } from "~/lib/seo";

import type { Route } from "./+types/collection";

export const links: Route.LinksFunction = () => [priceFontPreload];

/** The collection and one page of its products, in a single API request. */
export async function loader({ params, request }: Route.LoaderArgs) {
  try {
    const cursor = readCursor(request);
    const { data, page } = await catalogFor(request).getCollection(params.slug, cursor);
    return {
      collection: { slug: data.slug, name: data.name, description: data.description },
      products: data.products.map(toCardModel),
      cursor,
      nextCursor: page.nextCursor,
      fromStart: cursor === null,
    };
  } catch (error) {
    failAsResponse(error);
  }
}

export async function clientLoader({ serverLoader }: Route.ClientLoaderArgs) {
  const page = await serverLoader();
  const list = accumulate(`collection:${page.collection.slug}`, {
    items: page.products,
    cursor: page.cursor,
    nextCursor: page.nextCursor,
  });
  return { ...page, products: list.items, fromStart: list.fromStart };
}
clientLoader.hydrate = true as const;

const crumbsFor = (collection: { slug: string; name: string }): Crumb[] => [
  { name: "Collections", path: "/collections" },
  { name: collection.name, path: `/collections/${collection.slug}` },
];

export const meta: Route.MetaFunction = ({ loaderData, matches }) => {
  const { collection, cursor } = loaderData;
  const origin = originFrom(matches);
  return [
    ...pageMeta({
      title: collection.name,
      description:
        collection.description === ""
          ? `Pieces in the ${collection.name} collection.`
          : summarise(collection.description),
      origin,
      path: `/collections/${collection.slug}`,
      noIndex: cursor !== null || isDemonstration(collection.slug),
    }),
    breadcrumbStructuredData(origin, crumbsFor(collection)),
  ];
};

export default function Collection() {
  const { collection, products, nextCursor, fromStart } = useLoaderData<typeof loader>();

  return (
    <>
      <PageHeader
        title={collection.name}
        above={<Breadcrumbs crumbs={crumbsFor(collection)} />}
        aside={
          products.length === 0 ? undefined : (
            <Link
              to={`/shop?collection=${collection.slug}`}
              className="inline-flex h-10 items-center rounded-xs border border-line bg-paper px-3.5 text-small font-medium text-espresso transition-colors hover:border-espresso"
            >
              Filter this collection
            </Link>
          )
        }
      >
        {collection.description === "" ? null : <p>{collection.description}</p>}
      </PageHeader>
      <div className="shell border-t border-line pt-6 pb-section md:pt-8">
        {products.length === 0 ? (
          <EmptyState title="There are no pieces in this collection yet.">
            <p>Pieces will appear here as they are added to the collection.</p>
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
          <ProductList
            products={products}
            nextHref={
              nextCursor === null ? null : `/collections/${collection.slug}?cursor=${nextCursor}`
            }
            fromStart={fromStart}
            startHref={`/collections/${collection.slug}`}
            path={`/collections/${collection.slug}`}
          />
        )}
        {isDemonstration(collection.slug) ? <DemonstrationNotice className="mt-12" /> : null}
      </div>
    </>
  );
}
