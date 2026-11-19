import { Link } from "react-router";

import type { ProjectCard as ProjectCardModel } from "~/lib/studio/types";

import { Picture } from "./Picture";
import { PROJECT_COVER, useTransitioningTo, VIEW_TRANSITION } from "./transitions";

interface ProjectCardProps {
  project: ProjectCardModel;
  /** Portrait (4:5) or landscape (3:2) frame: the grid alternates them. */
  shape: "portrait" | "landscape";
  sizes: string;
  load?: "priority" | "eager" | "lazy";
  heading?: "h2" | "h3";
}

const KIND_LABEL = { concept_study: "Concept study", commission: "Project" } as const;

/**
 * A project in a grid: the photograph, the title and one line of metadata.
 * Everything that matters is visible without hovering; hover only adds a slow
 * approach to the photograph and draws the title's underline.
 *
 * The link starts a view transition where the browser supports it, and the
 * cover morphs into the project page's opening image.
 */
export function ProjectCard({
  project,
  shape,
  sizes,
  load = "lazy",
  heading: Heading = "h3",
}: ProjectCardProps) {
  const to = `/projects/${project.slug}`;
  const transitioning = useTransitioningTo(to);
  const photo = shape === "portrait" ? project.coverPortrait : project.cover;

  return (
    <article>
      <Link
        to={to}
        {...VIEW_TRANSITION}
        className="group block"
        aria-describedby={`${project.slug}-meta`}
      >
        <div data-reveal="image">
          <Picture
            photo={photo}
            sizes={sizes}
            load={load}
            aspect={shape === "portrait" ? "aspect-[4/5]" : "aspect-[3/2]"}
            imageClassName="media-zoom"
            {...(transitioning ? { transitionName: PROJECT_COVER } : {})}
          />
        </div>
        <div className="mt-4 flex items-baseline justify-between gap-6 md:mt-5">
          <Heading className="font-serif text-h3 font-light text-graphite">
            <span className="link-draw">{project.title}</span>
          </Heading>
        </div>
      </Link>
      <p id={`${project.slug}-meta`} className="meta mt-2 text-mist">
        {project.category}
        <span aria-hidden="true"> · </span>
        <span className="sr-only">, </span>
        {KIND_LABEL[project.kind]}
      </p>
    </article>
  );
}
