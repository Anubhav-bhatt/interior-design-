import { useLoaderData } from "react-router";

import { PageHeader } from "~/components/catalog/PageHeader";
import { manifestEntries } from "~/lib/media/manifest.server";
import { originFrom, pageMeta } from "~/lib/seo";

import type { Route } from "./+types/image-credits";

/** Attribution for every third-party image the site serves, from media/manifest.json. */
export function loader() {
  return {
    credits: manifestEntries().map((entry) => ({
      anchor: entry.anchor,
      title: entry.title,
      category: entry.category,
      creator: entry.creator,
      sourcePage: entry.sourcePage,
      sourceTitle: entry.sourceTitle,
      via: entry.via,
      license: entry.license,
    })),
  };
}

export const meta: Route.MetaFunction = ({ matches }) =>
  pageMeta({
    title: "Image credits",
    description: "Photographers, sources and licences for the images used on this site.",
    origin: originFrom(matches),
    path: "/image-credits",
  });

const USE: Record<string, string> = {
  editorial:
    "Reference photograph. It shows another space, chosen for its light, materials or proportions; it is not work by the studio.",
  demo: "Demonstration image on synthetic test products. Not a photograph of any product we sell.",
  product: "Product photograph",
};

export default function ImageCredits() {
  const { credits } = useLoaderData<typeof loader>();

  return (
    <>
      <PageHeader title="Image credits">
        <p>
          Every photograph on this site is the work of another photographer, used under the licence
          shown. None shows a project by the studio or a product for sale. Each has been resized and
          re-encoded for the web.
        </p>
      </PageHeader>
      <div className="shell pb-section">
        <ol className="grid gap-x-12 md:grid-cols-2">
          {credits.map((credit) => (
            <li
              key={credit.anchor}
              id={credit.anchor}
              className="scroll-mt-24 space-y-2 border-t border-line py-6 target:bg-paper md:px-4"
            >
              <h2 className="font-serif text-heading text-espresso">{credit.title}</h2>
              <p className="text-small text-muted">{USE[credit.category]}</p>
              <dl className="grid grid-cols-[7rem_1fr] gap-x-4 gap-y-1 text-small">
                <dt className="text-muted">Photograph</dt>
                <dd className="text-espresso">{credit.creator}</dd>
                <dt className="text-muted">Source</dt>
                <dd>
                  <a
                    href={credit.sourcePage}
                    className="text-espresso [background-size:100%_1px] hover:text-oxblood"
                  >
                    {credit.sourceTitle}
                  </a>
                  <span className="text-muted">
                    {" "}
                    (Wikimedia Commons{credit.via === null ? "" : `, originally on ${credit.via}`})
                  </span>
                </dd>
                <dt className="text-muted">Licence</dt>
                <dd>
                  <a
                    href={credit.license.url}
                    rel="license noopener"
                    className="text-espresso [background-size:100%_1px] hover:text-oxblood"
                  >
                    {credit.license.name}
                  </a>
                  {credit.license.shareAlike ? (
                    <span className="text-muted">
                      . Our adapted versions are shared under the same licence.
                    </span>
                  ) : null}
                </dd>
              </dl>
            </li>
          ))}
        </ol>
        <section
          aria-labelledby="generated-heading"
          className="mt-6 max-w-prose space-y-2 border-t border-line pt-6"
        >
          <h2 id="generated-heading" className="font-serif text-heading text-espresso">
            Demonstration pieces
          </h2>
          <p className="text-small text-muted">
            Pictures of pieces in the demonstration shop are original computer-generated images made
            for this project. They are not photographs, show no product that exists, and use no
            third-party models, textures or photographs.
          </p>
        </section>
      </div>
    </>
  );
}
