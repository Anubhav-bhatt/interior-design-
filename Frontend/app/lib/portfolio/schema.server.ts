import { z } from "zod";

import { isValidAssetKey } from "../media/keys";

/*
 * The portfolio's content model. Projects are editorial content maintained in
 * source (content.server.ts) and validated here when the server starts; the
 * test suite runs the same validation. The shape is that of the tables it
 * would become (see ARCHITECTURE.md, "Portfolio"):
 *
 *   portfolio_categories   slug, name, position
 *   portfolio_projects     slug, kind, category, status, position, title,
 *                          summary, introduction, premise, year, location
 *   portfolio_project_media  project, asset key, position, layout, caption
 *   portfolio_project_text   project, position, heading, body
 *
 * Every claim a project makes about the real world (year, location, client)
 * is optional and must be verified before it is filled in. Concept studies
 * never carry them.
 *
 * Phase 09 adds what a completed commission needs: the services delivered,
 * related projects, and a publication record (who approved it, when, and the
 * rights to its photography). A published commission cannot exist without
 * that record. Rules that need other data (that services exist, that related
 * projects are published, that photographs are of the right kind) are checked
 * by `validatePortfolioReferences` in portfolio.server.ts.
 */

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const slug = z.string().max(120).regex(SLUG, "lowercase words joined by single hyphens");
const assetKey = z.string().refine(isValidAssetKey, "not a valid media key");
const prose = (max: number) => z.string().trim().min(1).max(max);

export const categorySchema = z.strictObject({
  slug,
  name: prose(40),
});

/** A photograph placed in a project, by its media-manifest key. */
const media = z.strictObject({
  key: assetKey,
  /** A short caption of what the image shows. Credits are added from the manifest. */
  caption: prose(160).optional(),
});

/**
 * The project page is a sequence of spreads, so each page can be composed
 * rather than poured into one template:
 * - `full`: one landscape photograph across the gallery width;
 * - `offset`: one photograph to one side, with text beside it;
 * - `pair`: two photographs side by side;
 * - `text`: a paragraph on its own.
 */
const textBlock = z.strictObject({ heading: prose(80), body: prose(900) });

export const spreadSchema = z.discriminatedUnion("layout", [
  z.strictObject({ layout: z.literal("full"), image: media }),
  z.strictObject({
    layout: z.literal("offset"),
    image: media,
    align: z.enum(["left", "right"]),
    text: textBlock.optional(),
  }),
  z.strictObject({ layout: z.literal("pair"), images: z.tuple([media, media]) }),
  z.strictObject({ layout: z.literal("text"), text: textBlock }),
]);

export const projectSchema = z
  .strictObject({
    slug,
    title: prose(80),
    /**
     * `commission`: completed work for a client, published with the client's
     * approval and the studio's own photography. `concept_study`: a design
     * exploration illustrated with licensed reference photography; never
     * presented as built work.
     */
    kind: z.enum(["commission", "concept_study"]),
    category: slug,
    /** Only `published` projects are listed or reachable. */
    status: z.enum(["draft", "published"]),
    /** Ascending: the order of the projects index and of "next project". */
    position: z.number().int().min(0).max(10_000),
    /** One line, for cards and descriptions. */
    summary: prose(180),
    /** The opening paragraph of the project page. */
    introduction: prose(700),
    /** For a concept study: the question it explores. For a commission: the brief. */
    premise: prose(300),
    /** Verified facts only; null when not verified. */
    year: z.number().int().min(1900).max(2100).nullable(),
    location: prose(80).nullable(),
    materials: z.array(prose(40)).min(1).max(8),
    /**
     * Service IDs (lib/studio/content.server.ts). For a commission: the
     * services actually delivered, as verified. For a concept study: the
     * disciplines it explores.
     */
    services: z.array(slug).max(6).default([]),
    /** Other projects worth seeing next to this one (slugs). */
    related: z.array(slug).max(3).default([]),
    /**
     * Required for a published commission; never for a concept study. The
     * studio's record that the project may be published as described.
     */
    publication: z
      .strictObject({
        /** Who approved publishing the project (the client, or the studio for its own work). */
        approvedBy: prose(160),
        approvedOn: z.iso.date(),
        /** Who took the photographs and the written permission to publish them. */
        photographyRights: prose(300),
      })
      .nullable()
      .default(null),
    cover: media,
    spreads: z.array(spreadSchema).min(1).max(16),
  })
  .superRefine((project, ctx) => {
    if (project.kind === "concept_study" && (project.year !== null || project.location !== null)) {
      ctx.addIssue({
        code: "custom",
        path: ["kind"],
        message: "A concept study cannot carry a year or location: there is no built project",
      });
    }
    if (project.kind === "concept_study" && project.publication !== null) {
      ctx.addIssue({
        code: "custom",
        path: ["publication"],
        message: "A concept study has no client approval to record: it is not built work",
      });
    }
    if (
      project.kind === "commission" &&
      project.status === "published" &&
      project.publication === null
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["publication"],
        message:
          "A commission can be published only with its approval and photography rights recorded",
      });
    }
    if (project.related.includes(project.slug)) {
      ctx.addIssue({
        code: "custom",
        path: ["related"],
        message: "a project cannot relate to itself",
      });
    }
  });

export type CategoryContent = z.infer<typeof categorySchema>;
export type ProjectContent = z.infer<typeof projectSchema>;
export type SpreadContent = z.infer<typeof spreadSchema>;
export type MediaContent = z.infer<typeof media>;

export const portfolioSchema = z
  .strictObject({
    categories: z.array(categorySchema).min(1),
    projects: z.array(projectSchema),
  })
  .superRefine(({ categories, projects }, ctx) => {
    const categorySlugs = new Set(categories.map((category) => category.slug));
    if (categorySlugs.size !== categories.length) {
      ctx.addIssue({ code: "custom", path: ["categories"], message: "duplicate category slug" });
    }
    const seen = new Set<string>();
    projects.forEach((project, index) => {
      if (seen.has(project.slug)) {
        ctx.addIssue({ code: "custom", path: ["projects", index, "slug"], message: "duplicate" });
      }
      seen.add(project.slug);
      if (!categorySlugs.has(project.category)) {
        ctx.addIssue({
          code: "custom",
          path: ["projects", index, "category"],
          message: `unknown category "${project.category}"`,
        });
      }
    });
  });

export type PortfolioContent = z.infer<typeof portfolioSchema>;
