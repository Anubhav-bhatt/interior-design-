import { useLoaderData } from "react-router";

import {
  Credit,
  DraftNote,
  EnquiryBand,
  SectionLabel,
  TextAction,
} from "~/components/studio/Editorial";
import { Picture } from "~/components/studio/Picture";
import { originFrom, pageMeta } from "~/lib/seo";
import { disciplines } from "~/lib/studio/content.server";
import { photo } from "~/lib/studio/photos.server";

import type { Route } from "./+types/expertise";

export function loader() {
  return {
    disciplines: disciplines.map((discipline) => ({
      ...discipline,
      photo: photo(discipline.image, { variant: "portrait" }),
    })),
  };
}

export const meta: Route.MetaFunction = ({ matches }) =>
  pageMeta({
    title: "Expertise",
    description:
      "Interior architecture, interior design, space planning, and furniture, lighting and styling: what each involves and how a project begins.",
    origin: originFrom(matches),
    path: "/expertise",
  });

export default function Expertise() {
  const { disciplines } = useLoaderData<typeof loader>();

  return (
    <>
      <header className="shell-wide grid gap-x-12 gap-y-8 pt-14 pb-chapter md:grid-cols-12 md:pt-24">
        <div className="md:col-span-7">
          <SectionLabel>Expertise</SectionLabel>
          <h1 className="mt-5 max-w-[14ch] font-serif text-h1 font-light text-balance text-graphite">
            From the plan to the last object in the room.
          </h1>
        </div>
        <div className="space-y-6 md:col-span-4 md:col-start-9 md:self-end">
          <p className="text-lead text-graphite">
            Four disciplines, practised together. A project can begin with any one of them; most
            draw on all four.
          </p>
          <nav aria-label="Disciplines on this page">
            <ul className="border-t border-line">
              {disciplines.map((discipline) => (
                <li key={discipline.id} className="border-b border-line">
                  <a
                    href={`#${discipline.id}`}
                    className="flex min-h-11 items-center text-small text-graphite transition-colors hover:text-olive"
                  >
                    {discipline.name}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <DraftNote>
            The studio is confirming its services. This page describes the intended scope of work
            and refers to no completed project.
          </DraftNote>
        </div>
      </header>

      <div className="shell-wide space-y-28 pb-chapter md:space-y-44">
        {disciplines.map((discipline, index) => {
          const imageFirst = index % 2 === 0;
          return (
            <section
              key={discipline.id}
              id={discipline.id}
              aria-labelledby={`${discipline.id}-heading`}
              className="grid scroll-mt-24 gap-x-12 gap-y-10 md:grid-cols-12 md:items-center"
            >
              <figure
                className={
                  imageFirst ? "md:col-span-5" : "md:col-span-5 md:col-start-8 md:row-start-1"
                }
              >
                <div data-reveal="image">
                  <Picture
                    photo={discipline.photo}
                    sizes="(min-width: 48rem) 36vw, 100vw"
                    aspect="aspect-[4/5]"
                  />
                </div>
                <figcaption className="mt-3">
                  <Credit photo={discipline.photo} />
                </figcaption>
              </figure>
              <div
                data-reveal
                className={`space-y-6 ${
                  imageFirst ? "md:col-span-5 md:col-start-7" : "md:col-span-5 md:col-start-2"
                }`}
              >
                <h2
                  id={`${discipline.id}-heading`}
                  className="font-serif text-h2 font-light text-graphite"
                >
                  {discipline.name}
                </h2>
                <p className="text-lead text-graphite">{discipline.description}</p>
                <div>
                  <p className="meta text-mist">Typically includes</p>
                  <ul className="mt-3 border-t border-line">
                    {discipline.includes.map((item) => (
                      <li key={item} className="border-b border-line py-3 text-small text-graphite">
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
                <TextAction to="/contact">Discuss a project</TextAction>
              </div>
            </section>
          );
        })}
      </div>

      <EnquiryBand
        heading="Not sure where to begin?"
        body="Most projects start with a conversation about the space and how it should feel. You do not need a brief yet."
        also={{ action: "Request a property visit", to: "/contact?interest=visit" }}
      />
    </>
  );
}
