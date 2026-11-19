import { Fragment, type CSSProperties } from "react";
import { Link, useLoaderData } from "react-router";

import {
  ConceptNotice,
  Credit,
  EnquiryBand,
  SectionLabel,
  TextAction,
} from "~/components/studio/Editorial";
import { gridCell } from "~/components/studio/grid";
import { Picture } from "~/components/studio/Picture";
import { ProjectCard } from "~/components/studio/ProjectCard";
import { listProjects, onlyConceptStudies } from "~/lib/portfolio/portfolio.server";
import { originFrom, pageMeta } from "~/lib/seo";
import { taglineLines } from "~/lib/studio/tagline";
import { site } from "~/lib/site";
import { disciplines, homeStatement } from "~/lib/studio/content.server";
import { artDirectedPhoto, photo } from "~/lib/studio/photos.server";

import type { Route } from "./+types/home";

const HERO = "studio/dark-window-dining.jpg";

/** Everything on the homepage is studio content from source files: no API request is made. */
export function loader() {
  const hero = artDirectedPhoto(HERO, "tall");
  const intro = photo("studio/curtain-shadow.jpg", { variant: "portrait" });
  const studies = listProjects().slice(0, 4);
  const withPhotos = disciplines.map((discipline) => ({
    id: discipline.id,
    name: discipline.name,
    summary: discipline.summary,
    photo: photo(discipline.image, { variant: "portrait" }),
  }));
  // The expertise preview rests on a photograph not already shown elsewhere on the page,
  // so the same picture never appears twice within a scroll (hovering a row still shows its own).
  const shown = new Set(
    [hero?.wide, intro, ...studies.flatMap((study) => [study.cover, study.coverPortrait])]
      .map((item) => item?.credit?.anchor)
      .filter((anchor) => anchor !== undefined),
  );
  const resting = withPhotos.findIndex(
    (discipline) =>
      discipline.photo?.credit !== undefined &&
      discipline.photo.credit !== null &&
      !shown.has(discipline.photo.credit.anchor),
  );
  return {
    hero,
    intro,
    studies,
    conceptOnly: onlyConceptStudies(),
    disciplines: withPhotos,
    restingDiscipline: Math.max(0, resting),
    statement: homeStatement,
  };
}

export type HomeData = Awaited<ReturnType<typeof loader>>;

export const meta: Route.MetaFunction = ({ matches, loaderData }) => {
  const origin = originFrom(matches);
  const heroSrc = loaderData.hero?.wide.image.src;
  return [
    ...pageMeta({
      title: site.discipline,
      description: site.description,
      origin,
      path: "/",
      ...(heroSrc === undefined ? {} : { image: heroSrc }),
    }),
    {
      "script:ld+json": {
        "@context": "https://schema.org",
        "@type": "WebSite",
        name: site.name,
        url: `${origin}/`,
      },
    },
  ];
};

const delay = (ms: number): CSSProperties => ({ "--delay": `${ms}ms` }) as CSSProperties;
const line = (index: number): CSSProperties => ({ "--line": index }) as CSSProperties;
const revealDelay = (ms: number): CSSProperties =>
  ({ "--reveal-delay": `${ms}ms` }) as CSSProperties;

export default function Home() {
  const { hero, intro, studies, conceptOnly, disciplines, restingDiscipline, statement } =
    useLoaderData<HomeData>();

  return (
    <>
      {/* 1. The opening: one photograph, one line, one way in. */}
      <section
        aria-labelledby="hero-heading"
        className="relative isolate h-[100svh] max-h-[68rem] min-h-[36rem] overflow-hidden bg-graphite text-ivory"
      >
        <div className="absolute inset-0 animate-aperture">
          <Picture
            photo={hero?.wide ?? null}
            narrow={hero?.narrow ?? null}
            narrowWhen="narrow-or-portrait"
            sizes="100vw"
            narrowSizes="100vw"
            load="priority"
            aspect="size-full"
            imageClassName="animate-settle-image"
            focus="64% 50%"
          />
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,rgb(18_19_17/0.55)_0%,rgb(18_19_17/0)_18%,rgb(18_19_17/0.5)_38%,rgb(18_19_17/0.86)_64%,rgb(18_19_17/0.92)_100%)] md:bg-[linear-gradient(to_right,rgb(18_19_17/0.62)_0%,rgb(18_19_17/0.4)_36%,rgb(18_19_17/0)_58%),linear-gradient(to_bottom,rgb(18_19_17/0.5)_0%,rgb(18_19_17/0)_24%,rgb(18_19_17/0)_42%,rgb(18_19_17/0.84)_100%)]"
        />
        <div className="shell-wide relative flex h-full flex-col justify-end pb-8 md:pb-14">
          <p className="meta animate-fade-up text-ivory" style={delay(150)}>
            {site.discipline}
          </p>
          <h1
            id="hero-heading"
            className="mt-5 max-w-[13ch] font-serif text-hero font-light text-ivory md:mt-6"
          >
            {taglineLines(site.tagline).map((text, index) => (
              <Fragment key={text}>
                {index === 0 ? null : " "}
                <span className="block overflow-hidden pb-[0.06em]">
                  <span className="block animate-rise" style={line(index)}>
                    {text}
                  </span>
                </span>
              </Fragment>
            ))}
          </h1>
          <div className="mt-8 flex flex-wrap items-end justify-between gap-x-10 gap-y-4 md:mt-10">
            <div className="animate-fade-up" style={delay(650)}>
              <TextAction to="/projects" tone="dark">
                Explore projects
              </TextAction>
            </div>
            <div className="animate-fade-up" style={delay(900)}>
              <Credit photo={hero?.wide ?? null} tone="photo" />
            </div>
          </div>
        </div>
        {/* The header becomes solid once this line passes beneath it. */}
        <div id="hero-sentinel" aria-hidden="true" className="absolute inset-x-0 bottom-0 h-px" />
      </section>

      {/* 2. The work, first: what a visitor came to see. */}
      {studies.length === 0 ? null : (
        <section aria-labelledby="work-heading" className="shell-wide py-chapter">
          <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
            <h2 id="work-heading" className="font-serif text-h2 font-light text-graphite">
              {conceptOnly ? "Selected studies" : "Selected projects"}
            </h2>
            <TextAction to="/projects">All projects</TextAction>
          </div>
          {conceptOnly ? <ConceptNotice className="mt-6" /> : null}
          <ul className="mt-12 grid gap-x-8 gap-y-16 md:mt-16 md:grid-cols-12 md:gap-y-24">
            {studies.map((study, index) => {
              const layout = gridCell(index);
              return (
                <li key={study.slug} className={layout.item}>
                  <ProjectCard project={study} shape={layout.shape} sizes={layout.sizes} />
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* 3. The studio's philosophy, in a sentence. */}
      <section
        aria-labelledby="intro-heading"
        className="shell-wide grid gap-x-12 gap-y-10 border-t border-line pt-14 pb-chapter md:grid-cols-12 md:pt-20"
      >
        <div className="space-y-8 md:col-span-3">
          <h2 id="intro-heading" className="meta text-mist">
            The studio
          </h2>
          <figure className="max-w-56 max-md:hidden">
            <div data-reveal="image">
              <Picture photo={intro} sizes="14rem" aspect="aspect-[4/5]" />
            </div>
            <figcaption className="mt-3">
              <Credit photo={intro} />
            </figcaption>
          </figure>
        </div>
        <div className="space-y-10 md:col-span-8 md:col-start-5">
          <p
            data-reveal
            className="max-w-statement font-serif text-statement font-light text-pretty text-graphite"
          >
            {statement}
          </p>
          <div data-reveal style={revealDelay(120)}>
            <TextAction to="/studio">About the studio</TextAction>
          </div>
        </div>
      </section>

      {/* 4. What the studio does, with a preview that follows the pointer's row. */}
      <section aria-labelledby="expertise-heading" className="surface-dark py-chapter">
        <div className="disciplines shell-wide grid gap-x-12 gap-y-12 md:grid-cols-12">
          <div className="md:col-span-5">
            <SectionLabel tone="dark">Expertise</SectionLabel>
            <h2
              id="expertise-heading"
              className="mt-5 max-w-[16ch] font-serif text-h2 font-light text-balance"
            >
              From the plan to the last object in the room.
            </h2>
            <div
              aria-hidden="true"
              className="discipline-preview relative mt-12 hidden aspect-[4/5] max-w-[22rem] overflow-hidden bg-graphite-soft md:block"
            >
              {disciplines.map((discipline, index) => (
                <div
                  key={discipline.id}
                  className="absolute inset-0"
                  {...(index === restingDiscipline ? { "data-resting": "" } : {})}
                >
                  <Picture photo={discipline.photo} sizes="22rem" aspect="size-full" alt="" />
                </div>
              ))}
            </div>
          </div>
          <div className="md:col-span-6 md:col-start-7 md:self-end">
            <ol className="border-t border-line-dark">
              {disciplines.map((discipline, index) => (
                <li
                  key={discipline.id}
                  className="discipline border-b border-line-dark"
                  data-reveal
                  style={revealDelay(index * 80)}
                >
                  <Link
                    to={`/expertise#${discipline.id}`}
                    className="group grid gap-2 py-7 md:grid-cols-[minmax(0,1fr)_auto] md:items-baseline md:gap-x-8 md:py-9"
                  >
                    <h3 className="font-serif text-h3 font-light text-ivory transition-transform duration-700 ease-cinema group-hover:translate-x-2">
                      {discipline.name}
                    </h3>
                    <p className="max-w-[34ch] text-small text-dim md:col-span-2">
                      {discipline.summary}
                    </p>
                  </Link>
                </li>
              ))}
            </ol>
            <div className="mt-10">
              <TextAction to="/expertise" tone="dark">
                All expertise
              </TextAction>
            </div>
          </div>
        </div>
      </section>

      {/* 5. The invitation. */}
      <EnquiryBand />
    </>
  );
}
