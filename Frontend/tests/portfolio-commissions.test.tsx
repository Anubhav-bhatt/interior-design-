import { renderToString } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";

import { portfolioContent } from "~/lib/portfolio/content.server";
import { validatePortfolioReferences } from "~/lib/portfolio/portfolio.server";
import { portfolioSchema, type ProjectContent } from "~/lib/portfolio/schema.server";
import { disciplines } from "~/lib/studio/content.server";
import type { Photo, ProjectDetail } from "~/lib/studio/types";
import Project from "~/routes/project";

/*
 * Phase 09: a real, completed project can be added as content, without
 * changing any component, and the rules keep concept studies and completed
 * work apart: what each may claim, and what photographs each may show.
 */

const serviceIds = disciplines.map((discipline) => discipline.id);

/** A completed commission as the studio would supply it (fictional: used only in this test). */
function commission(overrides: Partial<ProjectContent> = {}): ProjectContent {
  return {
    slug: "test-commission",
    title: "Test commission",
    kind: "commission",
    category: "residential",
    status: "published",
    position: 99,
    summary: "A test fixture, never published.",
    introduction: "A test fixture standing in for a completed project supplied by the studio.",
    premise: "The client's brief, as agreed.",
    year: 2026,
    location: "Pune",
    materials: ["Lime plaster"],
    services: ["interior-architecture", "interior-design"],
    related: [],
    publication: {
      approvedBy: "The client, by email",
      approvedOn: "2026-11-18",
      photographyRights: "Photographs by the studio's photographer; written permission on file",
    },
    cover: { key: "projects/test-commission/cover.jpg" },
    spreads: [{ layout: "full", image: { key: "projects/test-commission/room.jpg" } }],
    ...overrides,
  };
}

/** The test's media manifest: the commission's photographs are the studio's own. */
const categoryOf = (key: string): string | null =>
  key.startsWith("projects/") ? "project" : key.startsWith("studio/") ? "editorial" : null;

const parse = (project: ProjectContent) =>
  portfolioSchema.safeParse({ categories: portfolioContent.categories, projects: [project] });

describe("completed commissions", () => {
  it("are valid content once their approval and photography rights are recorded", () => {
    const result = parse(commission());
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(validatePortfolioReferences(result.data, { categoryOf, serviceIds })).toEqual([]);
  });

  it("cannot be published without that record", () => {
    const result = parse(commission({ publication: null }));
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toMatch(/approval and photography rights/);
    // A draft may wait for it.
    expect(parse(commission({ publication: null, status: "draft" })).success).toBe(true);
  });

  it("show only the studio's own photography, never reference images of other spaces", () => {
    const parsed = portfolioSchema.parse({
      categories: portfolioContent.categories,
      projects: [commission({ cover: { key: "studio/spiral-stair.jpg" } })],
    });
    expect(validatePortfolioReferences(parsed, { categoryOf, serviceIds })).toEqual([
      'test-commission: studio/spiral-stair.jpg is "editorial"; a commission shows only the studio\'s own photography of it (project)',
    ]);
  });

  it("name only real services and published related projects", () => {
    const parsed = portfolioSchema.parse({
      categories: portfolioContent.categories,
      projects: [commission({ services: ["levitation"], related: ["no-such-project"] })],
    });
    expect(validatePortfolioReferences(parsed, { categoryOf, serviceIds })).toEqual([
      'test-commission: unknown service "levitation"',
      'test-commission: related project "no-such-project" is not a published project',
    ]);
  });
});

describe("concept studies", () => {
  it("may not carry a client approval, a year or a place", () => {
    const study = portfolioContent.projects[0];
    if (study === undefined) throw new Error("no concept study");
    expect(
      portfolioSchema.safeParse({
        categories: portfolioContent.categories,
        projects: [{ ...study, publication: commission().publication }],
      }).success,
    ).toBe(false);
    expect(
      portfolioSchema.safeParse({
        categories: portfolioContent.categories,
        projects: [{ ...study, year: 2025 }],
      }).success,
    ).toBe(false);
  });

  it("may not show photographs presented as the studio's own work", () => {
    const study = portfolioContent.projects[0];
    if (study === undefined) throw new Error("no concept study");
    const parsed = portfolioSchema.parse({
      categories: portfolioContent.categories,
      projects: [{ ...study, cover: { key: "projects/test-commission/cover.jpg" } }],
    });
    expect(validatePortfolioReferences(parsed, { categoryOf, serviceIds })[0]).toMatch(
      /a concept study uses only licensed reference photography/,
    );
  });

  it("all pass the cross-checks against the real manifest", async () => {
    const { manifestEntry } = await import("~/lib/media/manifest.server");
    const parsed = portfolioSchema.parse(portfolioContent);
    expect(
      validatePortfolioReferences(parsed, {
        categoryOf: (key) => manifestEntry(key)?.category ?? null,
        serviceIds,
      }),
    ).toEqual([]);
  });
});

describe("a completed project on the existing project page", () => {
  const photo = (anchor: string): Photo => ({
    image: {
      src: `/images/projects/test-commission/${anchor}.w1024.jpg`,
      width: 1600,
      height: 1067,
      sources: [],
      credit: null,
    } as unknown as Photo["image"],
    alt: "A living room with lime-plastered walls",
    orientation: "landscape",
    credit: {
      creator: "A. Photographer",
      license: "All rights reserved",
      anchor,
      kind: "commissioned",
    },
    caption: null,
  });

  const project: ProjectDetail = {
    slug: "test-commission",
    title: "Test commission",
    kind: "commission",
    category: "Residential",
    summary: "A test fixture, never published.",
    cover: photo("cover"),
    coverPortrait: photo("cover"),
    introduction: "A test fixture standing in for a completed project supplied by the studio.",
    premise: "The client's brief, as agreed.",
    year: 2026,
    location: "Pune",
    materials: ["Lime plaster"],
    services: [{ id: "interior-design", name: "Interior design" }],
    related: [{ slug: "thresholds", title: "Thresholds" }],
    spreads: [],
    next: null,
  };

  it("renders its verified facts and credits its own photographer, with no concept-study notice", () => {
    const Stub = createRoutesStub([{ id: "page", path: "/projects/:slug", Component: Project }]);
    const html = renderToString(
      <Stub
        initialEntries={["/projects/test-commission"]}
        hydrationData={{ loaderData: { page: { project } } }}
      />,
    );
    const text = html
      .replaceAll("<!-- -->", "")
      .replaceAll(/<[^>]+>/g, " ")
      .replaceAll("&#x27;", "'")
      .replaceAll(/\s+/g, " ");
    expect(text).toContain("Location Pune");
    expect(text).toContain("Year 2026");
    expect(text).toContain("Services Interior design");
    expect(text).toContain("Brief The client's brief, as agreed.");
    expect(text).toContain("Photograph by A. Photographer");
    expect(text).not.toContain("Reference photograph");
    expect(html).not.toContain('data-testid="concept-notice"');
    expect(html).toContain('href="/projects/thresholds"');
  });
});
