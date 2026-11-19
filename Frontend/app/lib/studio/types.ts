import type { ResolvedImage } from "~/lib/catalog/types";

/*
 * View models for the studio's pages. Built on the server; components receive
 * finished image URLs and text, never manifest records or provider settings.
 */

export type Orientation = "landscape" | "portrait" | "square";

/** A photograph ready to render: resolved files, alt text and its credit. */
export interface Photo {
  image: ResolvedImage;
  alt: string;
  orientation: Orientation;
  /** Shown beside reference photographs. Null only for the studio's own photography. */
  credit: {
    creator: string;
    license: string;
    anchor: string;
    /**
     * `reference`: licensed photography of other spaces (editorial).
     * `commissioned`: the studio's own photography of its project.
     */
    kind: "reference" | "commissioned";
  } | null;
  caption: string | null;
}

/** A photograph with a different crop for narrow screens (art direction). */
export interface ArtDirectedPhoto {
  wide: Photo;
  narrow: Photo | null;
}

export type ProjectKind = "commission" | "concept_study";

export interface ProjectCategoryLink {
  slug: string;
  name: string;
  count: number;
}

/** What a project card needs, and nothing more. */
export interface ProjectCard {
  slug: string;
  title: string;
  kind: ProjectKind;
  category: string;
  summary: string;
  cover: Photo | null;
  /** The cover cut to 4:5, for portrait positions in an editorial grid. */
  coverPortrait: Photo | null;
}

export type Spread =
  | { layout: "full"; image: Photo }
  | {
      layout: "offset";
      image: Photo;
      align: "left" | "right";
      text: { heading: string; body: string } | null;
    }
  | { layout: "pair"; images: [Photo, Photo] }
  | { layout: "text"; text: { heading: string; body: string } };

export interface ProjectDetail extends ProjectCard {
  introduction: string;
  premise: string;
  year: number | null;
  location: string | null;
  materials: string[];
  /** For a commission: services delivered; for a concept study: disciplines explored. */
  services: { id: string; name: string }[];
  related: { slug: string; title: string }[];
  spreads: Spread[];
  /** The next published project in order, wrapping to the first. */
  next: ProjectCard | null;
}
