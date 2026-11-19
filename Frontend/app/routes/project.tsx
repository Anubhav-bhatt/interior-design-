import type { CSSProperties } from "react";
import { data, Link, useLoaderData } from "react-router";

import { ConceptNotice, Credit, SectionLabel } from "~/components/studio/Editorial";
import { Picture } from "~/components/studio/Picture";
import {
  PROJECT_COVER,
  useTransitioningTo,
  VIEW_TRANSITION,
} from "~/components/studio/transitions";
import { getProject } from "~/lib/portfolio/portfolio.server";
import { breadcrumbStructuredData, originFrom, pageMeta } from "~/lib/seo";
import type { Photo, ProjectCard, Spread } from "~/lib/studio/types";

import type { Route } from "./+types/project";

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** A project page. Unknown, unpublished or malformed slugs are a 404. */
export function loader({ params }: Route.LoaderArgs) {
  const project = SLUG.test(params.slug) ? getProject(params.slug) : null;
  if (project === null) throw data({ reason: "not-found" }, { status: 404 });
  return { project };
}

const KIND_LABEL = { concept_study: "Concept study", commission: "Project" } as const;

export const meta: Route.MetaFunction = ({ matches, loaderData }) => {
  const { project } = loaderData;
  const origin = originFrom(matches);
  const path = `/projects/${project.slug}`;
  const images = [project.cover, ...project.spreads.flatMap(spreadPhotos)]
    .filter((photo) => photo !== null)
    .map((photo) => `${origin}${photo.image.src}`);
  return [
    ...pageMeta({
      title: project.title,
      description: `${KIND_LABEL[project.kind]} · ${project.category}. ${project.summary}`,
      origin,
      path,
      type: "article",
      ...(project.cover === null ? {} : { image: project.cover.image.src }),
    }),
    breadcrumbStructuredData(origin, [
      { name: "Projects", path: "/projects" },
      { name: project.title, path },
    ]),
    {
      "script:ld+json": {
        "@context": "https://schema.org",
        "@type": "CreativeWork",
        name: project.title,
        // Says what it is: a design study, not a built work.
        genre: KIND_LABEL[project.kind],
        description: project.introduction,
        url: `${origin}${path}`,
        ...(images.length === 0 ? {} : { image: images }),
      },
    },
  ];
};

function spreadPhotos(spread: Spread): Photo[] {
  switch (spread.layout) {
    case "full":
    case "offset":
      return [spread.image];
    case "pair":
      return spread.images;
    case "text":
      return [];
  }
}

const revealDelay = (ms: number): CSSProperties =>
  ({ "--reveal-delay": `${ms}ms` }) as CSSProperties;

function Caption({ photo }: { photo: Photo }) {
  return (
    <figcaption className="mt-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
      {photo.caption === null ? null : (
        <span className="text-small text-graphite">{photo.caption}</span>
      )}
      <Credit photo={photo} />
    </figcaption>
  );
}

function TextBlock({ text }: { text: { heading: string; body: string } }) {
  return (
    <div className="space-y-4" data-reveal>
      <h2 className="font-serif text-h3 font-light text-graphite">{text.heading}</h2>
      <p className="max-w-[40ch] text-body text-mist">{text.body}</p>
    </div>
  );
}

function SpreadView({ spread }: { spread: Spread }) {
  switch (spread.layout) {
    case "full":
      return (
        <figure>
          <div data-reveal="image">
            <Picture photo={spread.image} sizes="(min-width: 110rem) 110rem, 100vw" />
          </div>
          <Caption photo={spread.image} />
        </figure>
      );
    case "offset": {
      const portrait = spread.image.orientation === "portrait";
      const imageCols =
        spread.align === "left"
          ? portrait
            ? "md:col-span-5 md:col-start-2"
            : "md:col-span-7"
          : portrait
            ? "md:col-span-5 md:col-start-7"
            : "md:col-span-7 md:col-start-6";
      const textCols =
        spread.align === "left"
          ? "md:col-span-4 md:col-start-9 md:row-start-1"
          : portrait
            ? "md:col-span-4 md:col-start-2 md:row-start-1"
            : "md:col-span-4 md:col-start-1 md:row-start-1";
      return (
        <div className="grid gap-x-8 gap-y-8 md:grid-cols-12 md:items-end">
          <figure className={imageCols}>
            <div data-reveal="image">
              <Picture
                photo={spread.image}
                sizes={
                  portrait ? "(min-width: 48rem) 40vw, 100vw" : "(min-width: 48rem) 58vw, 100vw"
                }
              />
            </div>
            <Caption photo={spread.image} />
          </figure>
          {spread.text === null ? null : (
            <div className={`${textCols} md:pb-16`}>
              <TextBlock text={spread.text} />
            </div>
          )}
        </div>
      );
    }
    case "pair":
      return (
        <div className="grid gap-x-8 gap-y-12 sm:grid-cols-2">
          {spread.images.map((image, index) => (
            <figure key={image.image.src} className={index === 1 ? "sm:mt-24" : ""}>
              <div data-reveal="image" style={revealDelay(index * 120)}>
                <Picture
                  photo={image}
                  sizes="(min-width: 40rem) 48vw, 100vw"
                  aspect="aspect-[4/5]"
                />
              </div>
              <Caption photo={image} />
            </figure>
          ))}
        </div>
      );
    case "text":
      return (
        <div className="grid md:grid-cols-12">
          <div className="md:col-span-5 md:col-start-6">
            <TextBlock text={spread.text} />
          </div>
        </div>
      );
  }
}

function NextProject({ next }: { next: ProjectCard }) {
  const to = `/projects/${next.slug}`;
  const transitioning = useTransitioningTo(to);
  return (
    <section aria-labelledby="next-heading" className="border-t border-line">
      <Link
        to={to}
        {...VIEW_TRANSITION}
        className="group shell-wide grid items-center gap-x-12 gap-y-8 py-16 md:grid-cols-12 md:py-24"
      >
        <div className="space-y-4 md:col-span-5">
          <SectionLabel>
            <span id="next-heading">Next</span>
          </SectionLabel>
          <p className="font-serif text-h2 font-light text-graphite">
            <span className="link-draw">{next.title}</span>
          </p>
          <p className="meta text-mist">{next.category}</p>
        </div>
        <div className="md:col-span-6 md:col-start-7">
          <Picture
            photo={next.cover}
            sizes="(min-width: 48rem) 48vw, 100vw"
            aspect="aspect-[3/2]"
            alt=""
            imageClassName="media-zoom"
            {...(transitioning ? { transitionName: PROJECT_COVER } : {})}
          />
        </div>
      </Link>
    </section>
  );
}

export default function Project() {
  const { project } = useLoaderData<typeof loader>();
  // While leaving for the next project, its preview takes the shared name: one element per name.
  const leavingForNext = useTransitioningTo(
    project.next === null ? "/projects" : `/projects/${project.next.slug}`,
  );
  const facts: [string, string][] = [
    ["Type", KIND_LABEL[project.kind]],
    ["Category", project.category],
    ...(project.location === null ? [] : [["Location", project.location] as [string, string]]),
    ...(project.year === null ? [] : [["Year", String(project.year)] as [string, string]]),
    ...(project.services.length === 0
      ? []
      : [
          [
            // A commission lists services delivered; a concept study, the disciplines it explores.
            project.kind === "concept_study" ? "Disciplines" : "Services",
            project.services.map((service) => service.name).join(", "),
          ] as [string, string],
        ]),
    [project.kind === "concept_study" ? "Question" : "Brief", project.premise],
  ];

  return (
    <article>
      <header className="shell-wide pt-14 pb-10 md:pt-20 md:pb-14">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-2 text-small text-mist">
            <li>
              <Link to="/projects" className="hover:text-graphite">
                Projects
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="text-graphite">
              {project.title}
            </li>
          </ol>
        </nav>
        <p className="meta mt-10 text-mist">
          {KIND_LABEL[project.kind]} <span aria-hidden="true">·</span> {project.category}
        </p>
        <h1 className="mt-4 max-w-[16ch] font-serif text-h1 font-light text-balance text-graphite">
          {project.title}
        </h1>
      </header>

      <figure className="shell-wide">
        <Picture
          photo={project.cover}
          narrow={project.coverPortrait}
          sizes="(min-width: 110rem) 110rem, 100vw"
          narrowSizes="100vw"
          load="priority"
          aspect="aspect-[4/5] md:aspect-[16/9]"
          {...(leavingForNext ? {} : { transitionName: PROJECT_COVER })}
        />
        {project.cover === null ? null : <Caption photo={project.cover} />}
      </figure>

      <section
        aria-label="About this project"
        className="shell-wide grid gap-x-12 gap-y-12 py-chapter md:grid-cols-12"
      >
        <div className="space-y-8 md:col-span-4">
          <dl className="divide-y divide-line border-y border-line">
            {facts.map(([term, value]) => (
              <div key={term} className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-4 py-3.5">
                <dt className="meta pt-0.5 text-mist">{term}</dt>
                <dd className="text-small text-graphite">{value}</dd>
              </div>
            ))}
            <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-4 py-3.5">
              <dt className="meta pt-0.5 text-mist">Materials</dt>
              <dd className="text-small text-graphite">
                <ul>
                  {project.materials.map((material) => (
                    <li key={material}>{material}</li>
                  ))}
                </ul>
              </dd>
            </div>
            {project.related.length === 0 ? null : (
              <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-4 py-3.5">
                <dt className="meta pt-0.5 text-mist">Related</dt>
                <dd className="text-small text-graphite">
                  <ul>
                    {project.related.map((related) => (
                      <li key={related.slug}>
                        <Link to={`/projects/${related.slug}`} className="link-line">
                          {related.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            )}
          </dl>
          {project.kind === "concept_study" ? <ConceptNotice /> : null}
        </div>
        <p className="font-serif text-statement font-light text-pretty text-graphite md:col-span-7 md:col-start-6">
          {project.introduction}
        </p>
      </section>

      <div className="shell-wide space-y-24 pb-chapter md:space-y-40">
        {project.spreads.map((spread, index) => (
          <SpreadView key={index} spread={spread} />
        ))}
      </div>

      {project.next === null ? null : <NextProject next={project.next} />}
    </article>
  );
}
