import { Link, useLoaderData } from "react-router";

import { ConceptNotice, EnquiryBand, SectionLabel } from "~/components/studio/Editorial";
import { gridCell } from "~/components/studio/grid";
import { ProjectCard } from "~/components/studio/ProjectCard";
import { VIEW_TRANSITION } from "~/components/studio/transitions";
import {
  listProjects,
  onlyConceptStudies,
  portfolioCategories,
} from "~/lib/portfolio/portfolio.server";
import { originFrom, pageMeta } from "~/lib/seo";

import type { Route } from "./+types/projects";

/**
 * The projects index. The category is the URL (`?category=residential`), so a
 * filtered view can be linked, reloaded and reached with Back. A category that
 * does not exist is ignored rather than refused: the page shows every project
 * and is not indexed.
 */
export function loader({ request }: Route.LoaderArgs) {
  const requested = new URL(request.url).searchParams.get("category");
  const categories = portfolioCategories();
  const active = categories.find((category) => category.slug === requested) ?? null;
  return {
    categories,
    active: active?.slug ?? null,
    filtered: requested !== null,
    projects: listProjects(active?.slug ?? null),
    total: categories.reduce((sum, category) => sum + category.count, 0),
    conceptOnly: onlyConceptStudies(),
  };
}

export const meta: Route.MetaFunction = ({ matches, loaderData }) =>
  pageMeta({
    title: "Projects",
    description:
      "Projects and concept studies by the studio: residential, hospitality and interior architecture, presented with their materials and ideas.",
    origin: originFrom(matches),
    path: "/projects",
    // A filtered view is the same page in a different order of reading, not another page.
    noIndex: loaderData.filtered,
  });

const filterClass =
  "inline-flex min-h-11 items-center gap-1.5 text-small transition-colors hover:text-graphite aria-[current=page]:text-graphite aria-[current=page]:underline aria-[current=page]:decoration-1 aria-[current=page]:underline-offset-[6px]";

export default function Projects() {
  const { categories, active, projects, total, conceptOnly } = useLoaderData<typeof loader>();

  return (
    <>
      <header className="shell-wide pt-14 pb-10 md:pt-24 md:pb-14">
        <div className="grid gap-x-12 gap-y-8 md:grid-cols-12 md:items-end">
          <div className="md:col-span-7">
            <SectionLabel>{conceptOnly ? "Concept studies" : "Selected work"}</SectionLabel>
            <h1 className="mt-5 font-serif text-h1 font-light text-graphite">Projects</h1>
          </div>
          {conceptOnly ? <ConceptNotice className="md:col-span-5 md:mb-2" /> : null}
        </div>

        {categories.length > 1 ? (
          <nav aria-label="Filter projects by category" className="mt-12 border-t border-line pt-4">
            <ul className="flex flex-wrap gap-x-7 gap-y-1 text-mist">
              <li>
                <Link
                  to="/projects"
                  preventScrollReset
                  {...VIEW_TRANSITION}
                  aria-current={active === null ? "page" : undefined}
                  className={filterClass}
                >
                  All <span className="text-label tabular-nums">{total}</span>
                </Link>
              </li>
              {categories.map((category) => (
                <li key={category.slug}>
                  <Link
                    to={`/projects?category=${category.slug}`}
                    preventScrollReset
                    {...VIEW_TRANSITION}
                    aria-current={active === category.slug ? "page" : undefined}
                    className={filterClass}
                  >
                    {category.name}{" "}
                    <span className="text-label tabular-nums">{category.count}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
      </header>

      <section aria-label="Project list" className="shell-wide pb-chapter">
        <p role="status" className="sr-only">
          {`${projects.length} ${projects.length === 1 ? "project" : "projects"} shown`}
        </p>
        {projects.length === 0 ? (
          <p className="max-w-prose py-16 font-serif text-statement font-light text-graphite">
            Projects will appear here once they are published.
          </p>
        ) : (
          <ul className="grid gap-x-8 gap-y-16 md:grid-cols-12 md:gap-y-24">
            {projects.map((project, index) => {
              const cell = gridCell(index);
              return (
                <li key={project.slug} className={cell.item}>
                  <ProjectCard
                    project={project}
                    shape={cell.shape}
                    sizes={cell.sizes}
                    heading="h2"
                    load={index === 0 ? "priority" : index === 1 ? "eager" : "lazy"}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <EnquiryBand
        heading="How a project is made."
        body="Interior architecture, interior design, space planning, and the furniture, light and objects that finish a room."
        action="Explore expertise"
        to="/expertise"
      />
    </>
  );
}
