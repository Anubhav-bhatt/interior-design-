import type { CSSProperties } from "react";
import { useLoaderData } from "react-router";

import { Credit, DraftNote, EnquiryBand, SectionLabel } from "~/components/studio/Editorial";
import { Picture } from "~/components/studio/Picture";
import { businessProfile, confirmed } from "~/lib/business/profile";
import { originFrom, pageMeta } from "~/lib/seo";
import { site } from "~/lib/site";
import { principles, processSteps, studioIntroduction } from "~/lib/studio/content.server";
import { photo } from "~/lib/studio/photos.server";

import type { Route } from "./+types/studio";

export function loader() {
  return {
    introduction: studioIntroduction,
    principles,
    process: processSteps,
    light: photo("studio/light-on-concrete.jpg"),
    object: photo("studio/vase-in-sunlight.jpg"),
    // Shown only once the studio has confirmed them, with permission to publish.
    people: [
      ...(confirmed(businessProfile.people.founders) ?? []),
      ...(confirmed(businessProfile.people.team) ?? []),
    ],
  };
}

export const meta: Route.MetaFunction = ({ matches }) =>
  pageMeta({
    title: "Studio",
    description: `${site.name}: an interior architecture and design studio. How the studio thinks about light, use and materials, and how a project unfolds.`,
    origin: originFrom(matches),
    path: "/studio",
  });

const revealDelay = (ms: number): CSSProperties =>
  ({ "--reveal-delay": `${ms}ms` }) as CSSProperties;

export default function Studio() {
  const { introduction, principles, process, light, object, people } =
    useLoaderData<typeof loader>();

  return (
    <>
      <header className="shell-wide pt-14 pb-16 md:pt-24 md:pb-24">
        <SectionLabel>Studio</SectionLabel>
        <h1 className="mt-6 max-w-statement font-serif text-h2 font-light text-pretty text-graphite">
          {introduction}
        </h1>
        <div className="mt-10">
          <DraftNote>
            The studio&rsquo;s introduction, principles and process are awaiting confirmation. The
            studio&rsquo;s team and credentials will be introduced here when they are ready to be
            published.
          </DraftNote>
        </div>
      </header>

      {/* Two references hung like prints, at different heights. */}
      <section aria-label="References" className="shell-wide grid gap-8 pb-chapter md:grid-cols-12">
        <figure className="md:col-span-5 md:col-start-2">
          <div data-reveal="image">
            <Picture photo={light} sizes="(min-width: 48rem) 36vw, 100vw" aspect="aspect-[4/5]" />
          </div>
          <figcaption className="mt-3">
            <Credit photo={light} />
          </figcaption>
        </figure>
        <figure className="md:col-span-4 md:col-start-8 md:mt-48">
          <div data-reveal="image" style={revealDelay(120)}>
            <Picture photo={object} sizes="(min-width: 48rem) 30vw, 100vw" aspect="aspect-[4/5]" />
          </div>
          <figcaption className="mt-3">
            <Credit photo={object} />
          </figcaption>
        </figure>
      </section>

      <section aria-labelledby="principles-heading" className="surface-dark py-chapter">
        <div className="shell-wide">
          <h2 id="principles-heading" className="meta text-dim">
            Principles
          </h2>
          <ul className="mt-12 grid gap-x-12 gap-y-14 md:grid-cols-3">
            {principles.map((principle, index) => (
              <li
                key={principle.title}
                className="space-y-4 border-t border-line-dark pt-6"
                data-reveal
                style={revealDelay(index * 100)}
              >
                <h3 className="font-serif text-h2 font-light text-ivory">{principle.title}</h3>
                <p className="max-w-[34ch] text-body text-dim">{principle.body}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section
        aria-labelledby="process-heading"
        className="shell-wide grid gap-x-12 gap-y-10 py-chapter md:grid-cols-12"
      >
        <div className="md:col-span-4">
          <SectionLabel>How a project unfolds</SectionLabel>
          <h2 id="process-heading" className="mt-5 font-serif text-h2 font-light text-graphite">
            Process
          </h2>
        </div>
        <ol className="border-t border-line md:col-span-7 md:col-start-6">
          {process.map((step) => (
            <li
              key={step.title}
              data-reveal
              className="grid gap-2 border-b border-line py-6 md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] md:gap-8"
            >
              <h3 className="font-serif text-h3 font-light text-graphite">{step.title}</h3>
              <p className="text-body text-mist">{step.body}</p>
            </li>
          ))}
        </ol>
      </section>

      {people.length === 0 ? null : (
        <section
          aria-labelledby="people-heading"
          className="shell-wide grid gap-x-12 gap-y-10 pb-chapter md:grid-cols-12"
          data-testid="studio-people"
        >
          <h2
            id="people-heading"
            className="font-serif text-h2 font-light text-graphite md:col-span-4"
          >
            People
          </h2>
          <ul className="border-t border-line md:col-span-7 md:col-start-6">
            {people.map((person) => (
              <li
                key={person.name}
                className="grid gap-2 border-b border-line py-6 md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] md:gap-8"
              >
                <div>
                  <h3 className="font-serif text-h3 font-light text-graphite">{person.name}</h3>
                  <p className="meta mt-1 text-mist">{person.role}</p>
                </div>
                <p className="text-body text-mist">{person.biography}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <EnquiryBand
        heading="Meet the studio."
        body="Ask for an appointment, and tell us a little about the space before we talk."
        action="Request a studio appointment"
        to="/contact?interest=studio"
      />
    </>
  );
}
