/*
 * The studio's own words for the Expertise and Studio pages.
 *
 * DRAFT CONTENT. The business has stated only that it is an interior design
 * and interior architecture studio. The disciplines, inclusions, principles
 * and process below describe that work in general terms so the pages can be
 * reviewed; they claim no clients, completed projects, awards, years of
 * practice, team members or address. While `site.draftContent` is true the
 * pages say so. Confirm or correct every line before launch.
 */

export interface Discipline {
  /** Anchor on the Expertise page. */
  id: string;
  name: string;
  /** One line, for the homepage list. */
  summary: string;
  /** A short paragraph for the Expertise page. */
  description: string;
  includes: readonly string[];
  /** Media-manifest key of the illustrating reference photograph. */
  image: string;
}

export const disciplines: readonly Discipline[] = [
  {
    id: "interior-architecture",
    name: "Interior architecture",
    summary: "The fixed elements of a room: walls, openings, stairs, joinery and light.",
    description:
      "Plans and sections come before surfaces. Interior architecture settles what is built into a space and stays there: where walls stand and openings fall, how a stair turns, which joinery is drawn for the room, and how daylight and artificial light are brought in.",
    includes: [
      "Measured survey and existing plans",
      "Layouts, sections and elevations",
      "Joinery and detail drawings",
      "Lighting design",
    ],
    image: "studio/spiral-stair.jpg",
  },
  {
    id: "interior-design",
    name: "Interior design",
    summary: "The complete interior: materials, colour, furniture and the detail that binds them.",
    description:
      "The interior as one composition. Materials and colour are chosen together, against real samples and in the room's own light, and every piece of furniture is placed for how the space will actually be used.",
    includes: [
      "Concept and material palette",
      "Finishes and colour schedule",
      "Furniture and fabric selection",
      "Samples reviewed in place",
    ],
    image: "studio/armchair-by-window.jpg",
  },
  {
    id: "space-planning",
    name: "Space planning",
    summary: "How a space is used before how it looks: movement, proportion and order.",
    description:
      "Before anything is chosen, the plan is tested against the day it has to hold: who arrives where, what needs to be near what, which rooms need quiet and which need light. Good planning is the part of a design nobody notices.",
    includes: [
      "Brief and requirements",
      "Circulation and zoning studies",
      "Furniture layouts at scale",
      "Options compared side by side",
    ],
    image: "studio/double-doors-white-room.jpg",
  },
  {
    id: "furniture-lighting-styling",
    name: "Furniture, lighting and styling",
    summary: "Pieces specified, sourced or drawn for the room, and the final arrangement.",
    description:
      "The last layer, and the one closest to the hand. Lamps, rugs, upholstery and objects are specified or drawn for the room, then arranged on site, so the finished space is complete on the day it is handed over.",
    includes: [
      "Furniture and lighting specification",
      "Rugs, textiles and objects",
      "Procurement schedules",
      "Final styling on site",
    ],
    image: "studio/lamp-on-sage-wall.jpg",
  },
];

/** The homepage's one statement of the studio's philosophy (draft, see the note above). */
export const homeStatement =
  "We design interiors from the inside out: from the way light enters a room, the routes people take through it and the materials they touch every day. Architecture and decoration are one decision, not two.";

export const studioIntroduction =
  "An interior architecture and design studio. We plan spaces around how they will be lived in, and build them from light, proportion and materials that age well.";

export const principles: readonly { title: string; body: string }[] = [
  {
    title: "Light first",
    body: "Daylight decides more about a room than any finish. Plans begin with where it falls, at which hour, and what it should land on.",
  },
  {
    title: "Built for use",
    body: "A space is designed around the life it will hold: how people arrive, sit, cook, work and rest in it, not how it photographs empty.",
  },
  {
    title: "Honest materials",
    body: "Timber, stone, lime, linen and wool, chosen for how they feel and how they age. Few of them, used well, in the places they can be touched.",
  },
];

export const processSteps: readonly { title: string; body: string }[] = [
  {
    title: "Conversation",
    body: "A first meeting about the space, the people who will use it, the timescale and the budget.",
  },
  {
    title: "Survey and brief",
    body: "The space is measured and photographed, and the brief is written down and agreed.",
  },
  {
    title: "Concept",
    body: "Plans, a material palette and the character of each room, presented together.",
  },
  {
    title: "Design development",
    body: "Drawings, details, finishes and furniture, refined until every decision is made.",
  },
  {
    title: "Delivery",
    body: "Coordination with the people who build and supply it, through to the final arrangement of the rooms.",
  },
];
