import { manifestEntry } from "../media/manifest.server";
import { disciplines } from "../studio/content.server";
import { photo } from "../studio/photos.server";
import type {
  Photo,
  ProjectCard,
  ProjectCategoryLink,
  ProjectDetail,
  Spread,
} from "../studio/types";
import { portfolioContent } from "./content.server";
import {
  portfolioSchema,
  type MediaContent,
  type PortfolioContent,
  type ProjectContent,
} from "./schema.server";

/*
 * Read-only queries over the portfolio, for route loaders. The content is
 * validated once, when this module is first loaded: invalid content stops the
 * server from starting rather than rendering a wrong page. Visibility is
 * decided here, in one place: only `published` projects exist to the site.
 */

let validated: PortfolioContent | undefined;

function content(): PortfolioContent {
  if (validated === undefined) {
    const parsed = portfolioSchema.parse(portfolioContent);
    const problems = validatePortfolioReferences(parsed, {
      categoryOf: (key) => manifestEntry(key)?.category ?? null,
      serviceIds: disciplines.map((discipline) => discipline.id),
    });
    if (problems.length > 0) {
      throw new Error(`The portfolio content is not valid:\n  - ${problems.join("\n  - ")}`);
    }
    validated = parsed;
  }
  return validated;
}

/** Every photograph a project places: its cover and those in its spreads. */
function mediaKeys(project: ProjectContent): string[] {
  return [
    project.cover.key,
    ...project.spreads.flatMap((spread) =>
      spread.layout === "pair"
        ? spread.images.map((image) => image.key)
        : spread.layout === "text"
          ? []
          : [spread.image.key],
    ),
  ];
}

/**
 * The rules that need more than one project, or the media manifest:
 * - a concept study is illustrated only with licensed reference photography
 *   (`editorial`), never with photographs presented as the studio's work;
 * - a commission shows only the studio's own photography of that project
 *   (`project`), never reference photographs of other spaces;
 * - services name real services, and related projects are published projects.
 * Returns the problems found; none means valid.
 */
export function validatePortfolioReferences(
  portfolio: PortfolioContent,
  {
    categoryOf,
    serviceIds,
  }: { categoryOf: (key: string) => string | null; serviceIds: readonly string[] },
): string[] {
  const problems: string[] = [];
  const publishedSlugs = new Set(
    portfolio.projects.filter((project) => project.status === "published").map((p) => p.slug),
  );
  for (const project of portfolio.projects) {
    const allowed = project.kind === "concept_study" ? "editorial" : "project";
    for (const key of mediaKeys(project)) {
      const category = categoryOf(key);
      if (category === null) problems.push(`${project.slug}: no media-manifest entry for ${key}`);
      else if (category !== allowed) {
        problems.push(
          project.kind === "concept_study"
            ? `${project.slug}: ${key} is "${category}"; a concept study uses only licensed reference photography (editorial)`
            : `${project.slug}: ${key} is "${category}"; a commission shows only the studio's own photography of it (project)`,
        );
      }
    }
    for (const service of project.services) {
      if (!serviceIds.includes(service))
        problems.push(`${project.slug}: unknown service "${service}"`);
    }
    for (const related of project.related) {
      if (!publishedSlugs.has(related)) {
        problems.push(`${project.slug}: related project "${related}" is not a published project`);
      }
    }
  }
  return problems;
}

function published(): ProjectContent[] {
  return content()
    .projects.filter((project) => project.status === "published")
    .sort((a, b) => a.position - b.position || a.slug.localeCompare(b.slug));
}

function categoryName(slug: string): string {
  return content().categories.find((category) => category.slug === slug)?.name ?? slug;
}

function mediaPhoto(media: MediaContent): Photo | null {
  return photo(media.key, media.caption === undefined ? {} : { caption: media.caption });
}

/**
 * For a 4:5 frame: the photograph's own 4:5 crop when the pipeline made one,
 * so a landscape is not cut down to a third of its width and enlarged.
 */
function portraitPhoto(media: MediaContent): Photo | null {
  return (
    photo(media.key, {
      variant: "portrait",
      ...(media.caption === undefined ? {} : { caption: media.caption }),
    }) ?? mediaPhoto(media)
  );
}

function toCard(project: ProjectContent): ProjectCard {
  return {
    slug: project.slug,
    title: project.title,
    kind: project.kind,
    category: categoryName(project.category),
    summary: project.summary,
    cover: mediaPhoto(project.cover),
    coverPortrait: portraitPhoto(project.cover),
  };
}

function toSpread(spread: ProjectContent["spreads"][number]): Spread | null {
  switch (spread.layout) {
    case "full": {
      const image = mediaPhoto(spread.image);
      return image === null ? null : { layout: "full", image };
    }
    case "offset": {
      const image = mediaPhoto(spread.image);
      return image === null
        ? spread.text === undefined
          ? null
          : { layout: "text", text: spread.text }
        : { layout: "offset", image, align: spread.align, text: spread.text ?? null };
    }
    case "pair": {
      // Pairs are shown in 4:5 frames.
      const [first, second] = spread.images.map(portraitPhoto);
      if (first === null || first === undefined || second === null || second === undefined) {
        return null;
      }
      return { layout: "pair", images: [first, second] };
    }
    case "text":
      return { layout: "text", text: spread.text };
  }
}

/** Categories that have at least one published project, in the content's order. */
export function portfolioCategories(): ProjectCategoryLink[] {
  const projects = published();
  return content()
    .categories.map((category) => ({
      slug: category.slug,
      name: category.name,
      count: projects.filter((project) => project.category === category.slug).length,
    }))
    .filter((category) => category.count > 0);
}

/** Published projects in order, optionally of one category. */
export function listProjects(category: string | null = null): ProjectCard[] {
  return published()
    .filter((project) => category === null || project.category === category)
    .map(toCard);
}

/** True when the portfolio holds no completed commissions, only concept studies. */
export function onlyConceptStudies(): boolean {
  return published().every((project) => project.kind === "concept_study");
}

/** A published project by slug, with the next one for the "next project" link; null otherwise. */
export function getProject(slug: string): ProjectDetail | null {
  const projects = published();
  const index = projects.findIndex((project) => project.slug === slug);
  const project = projects[index];
  if (project === undefined) return null;
  const following = projects.length > 1 ? projects[(index + 1) % projects.length] : undefined;
  return {
    ...toCard(project),
    introduction: project.introduction,
    premise: project.premise,
    year: project.year,
    location: project.location,
    materials: project.materials,
    services: project.services
      .map((id) => disciplines.find((discipline) => discipline.id === id))
      .filter((discipline) => discipline !== undefined)
      .map((discipline) => ({ id: discipline.id, name: discipline.name })),
    related: projects
      .filter((candidate) => project.related.includes(candidate.slug))
      .map((candidate) => ({ slug: candidate.slug, title: candidate.title })),
    spreads: project.spreads.map(toSpread).filter((spread) => spread !== null),
    next: following === undefined ? null : toCard(following),
  };
}
