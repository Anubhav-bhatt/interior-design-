import { data, Link, useLoaderData } from "react-router";

import { SectionLabel } from "~/components/studio/Editorial";
import { LEGAL_DOCUMENTS, legalDocumentsApproved, type LegalDocument } from "~/lib/legal/documents";
import { originFrom, pageMeta } from "~/lib/seo";

import type { Route } from "./+types/legal";

/*
 * /privacy, /terms and /cookies: one quiet reading page, its content in
 * lib/legal/documents.ts. While the documents await the studio's (and its
 * adviser's) approval they say so at the top and are not indexed.
 */

export function loader({ request }: Route.LoaderArgs) {
  const slug = new URL(request.url).pathname.replace(/^\/|\/$/g, "");
  const document: LegalDocument | undefined =
    slug in LEGAL_DOCUMENTS ? LEGAL_DOCUMENTS[slug as keyof typeof LEGAL_DOCUMENTS] : undefined;
  if (document === undefined) throw data(null, { status: 404 });
  return { document, approved: legalDocumentsApproved };
}

export const meta: Route.MetaFunction = ({ matches, loaderData }) =>
  pageMeta({
    title: loaderData.document.title,
    description: loaderData.document.summary,
    origin: originFrom(matches),
    path: `/${loaderData.document.slug}`,
    noIndex: !loaderData.approved,
  });

const RELATED = [
  { label: "Privacy", to: "/privacy" },
  { label: "Terms of use", to: "/terms" },
  { label: "Cookies", to: "/cookies" },
  { label: "Image credits", to: "/image-credits" },
] as const;

export default function Legal() {
  const { document, approved } = useLoaderData<typeof loader>();

  return (
    <article className="shell-wide grid gap-x-12 gap-y-10 pt-14 pb-chapter md:grid-cols-12 md:pt-24">
      <header className="space-y-6 md:col-span-4">
        <SectionLabel>Information</SectionLabel>
        <h1 className="font-serif text-h1 font-light text-graphite">{document.title}</h1>
        <p className="max-w-[34ch] text-body text-mist">{document.summary}</p>
        {approved ? null : (
          <p
            className="max-w-[36ch] border-l border-olive pl-4 text-small text-graphite"
            data-testid="legal-draft"
          >
            <span className="meta mr-2 text-olive">Draft</span>
            Written to match how this website works, for review by the studio and its legal adviser.
            Bracketed details are still to be confirmed.
          </p>
        )}
      </header>

      <div className="min-w-0 space-y-12 md:col-span-7 md:col-start-6">
        {document.sections.map((section) => (
          <section key={section.id} id={section.id} aria-labelledby={`${section.id}-heading`}>
            <h2
              id={`${section.id}-heading`}
              className="font-serif text-h3 font-light text-graphite"
            >
              {section.heading}
            </h2>
            <div className="mt-4 max-w-prose space-y-4 text-body text-graphite">
              {section.paragraphs?.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
              {section.list === undefined ? null : (
                <ul className="list-disc space-y-2 pl-5 marker:text-mist">
                  {section.list.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}
              {section.table === undefined ? null : (
                <div className="overflow-x-auto">
                  <table className="w-full border-t border-line text-left text-small">
                    <thead>
                      <tr>
                        {section.table.head.map((cell) => (
                          <th key={cell} scope="col" className="py-3 pr-6 font-medium text-mist">
                            {cell}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {section.table.rows.map((row) => (
                        <tr key={row[0]} className="border-t border-line align-top">
                          {row.map((cell, index) =>
                            index === 0 ? (
                              <th key={cell} scope="row" className="py-3 pr-6 font-medium">
                                {cell}
                              </th>
                            ) : (
                              <td key={cell} className="py-3 pr-6">
                                {cell}
                              </td>
                            ),
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        ))}

        <nav aria-label="Information" className="border-t border-line pt-6">
          <ul className="flex flex-wrap gap-x-8 gap-y-2">
            {RELATED.filter((link) => link.to !== `/${document.slug}`).map((link) => (
              <li key={link.to}>
                <Link
                  to={link.to}
                  className="inline-flex min-h-11 items-center text-small text-graphite underline decoration-line underline-offset-4 hover:decoration-graphite"
                >
                  {link.label}
                </Link>
              </li>
            ))}
            <li>
              <Link
                to="/contact"
                className="inline-flex min-h-11 items-center text-small text-graphite underline decoration-line underline-offset-4 hover:decoration-graphite"
              >
                Discuss a project
              </Link>
            </li>
          </ul>
        </nav>
      </div>
    </article>
  );
}
