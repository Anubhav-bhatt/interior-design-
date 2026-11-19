import type { PortfolioContent } from "./schema.server";

/*
 * The portfolio's content, validated by schema.server.ts when the server starts.
 *
 * NO COMMISSIONS ARE PUBLISHED YET. Every project below is a concept study: a
 * design exploration written by the studio and illustrated with licensed
 * reference photographs of other spaces (credited in media/manifest.json and
 * on /image-credits). None shows work by the studio, and none names a client,
 * a year or a location.
 *
 * To publish a completed project: add the studio's own photography to the
 * media manifest as `category: "editorial"` with the owner as the source, then
 * add an entry here with `kind: "commission"`, verified year and location, and
 * the client's approval recorded outside this file.
 */
export const portfolioContent: PortfolioContent = {
  categories: [
    { slug: "residential", name: "Residential" },
    { slug: "hospitality", name: "Hospitality" },
    { slug: "interior-architecture", name: "Interior architecture" },
    { slug: "material-study", name: "Material study" },
  ],
  projects: [
    {
      slug: "the-morning-apartment",
      title: "The Morning Apartment",
      kind: "concept_study",
      category: "residential",
      status: "published",
      position: 10,
      summary: "An apartment arranged around the first light of the day.",
      introduction:
        "How would a home feel if it were planned around the morning? This study follows daylight through an apartment: linen that softens rather than blocks it, timber that warms as the sun reaches it, and rooms ordered so the day begins in the brightest one.",
      premise: "An apartment for two with east-facing windows and one long living room.",
      year: null,
      location: null,
      materials: ["Sheer linen", "Oiled oak", "Limewashed plaster", "Wool bouclé"],
      services: ["interior-design", "space-planning", "furniture-lighting-styling"],
      related: [],
      publication: null,
      cover: { key: "studio/sunlit-timber-table.jpg" },
      spreads: [
        {
          layout: "offset",
          align: "left",
          image: { key: "studio/armchair-by-window.jpg", caption: "Reading chair by the window" },
          text: {
            heading: "Soft edges",
            body: "Curtains filter the light instead of shutting it out, so in the morning the room is lit by the fabric itself. Furniture is chosen for how it reads against a bright window: open frames, low arms, a cushion that catches the light.",
          },
        },
        {
          layout: "pair",
          images: [
            { key: "studio/curtain-shadow.jpg", caption: "Shadow on linen" },
            { key: "studio/wall-lamp-side-table.jpg", caption: "A lamp for the evening" },
          ],
        },
        {
          layout: "text",
          text: {
            heading: "A quiet room at the back",
            body: "The bedroom faces away from the sunrise. Its walls are a warm white, its linen pale and plain, and the only object that asks for attention is a single plant.",
          },
        },
        {
          layout: "offset",
          align: "right",
          image: { key: "studio/bed-and-plant.jpg", caption: "Bedroom corner" },
        },
      ],
    },
    {
      slug: "a-room-for-long-dinners",
      title: "A Room for Long Dinners",
      kind: "concept_study",
      category: "hospitality",
      status: "published",
      position: 20,
      summary: "A dining room designed for evenings that are meant to last.",
      introduction:
        "Restaurants are often lit for arrival and furnished for turnover. This study asks the opposite question: what does a room need for a dinner to go on for three hours? Low, warm light; tables that each hold their own pool of it; chairs you forget you are sitting on.",
      premise: "A small dining room of a dozen tables, reached along a narrow corridor.",
      year: null,
      location: null,
      materials: ["Walnut", "Smoked oak panelling", "Glazed ceramic", "Frosted glass"],
      services: ["interior-architecture", "interior-design", "furniture-lighting-styling"],
      related: [],
      publication: null,
      cover: { key: "studio/lit-corridor.jpg" },
      spreads: [
        {
          layout: "text",
          text: {
            heading: "Arrival",
            body: "The approach is kept dark so the room feels warm when you reach it. Light spills from the doorway ahead, and the corridor's timber lining carries it along the floor.",
          },
        },
        {
          layout: "offset",
          align: "left",
          image: { key: "studio/chair-and-round-table.jpg", caption: "Walnut table, timber chair" },
          text: {
            heading: "The table",
            body: "Tables are round and a little smaller than usual, so conversation never has to cross more than an arm's length. Walnut tops and timber chairs: nothing that throws the light back.",
          },
        },
        {
          layout: "full",
          image: { key: "studio/chairs-against-glass.jpg", caption: "Two places, facing" },
        },
        {
          layout: "offset",
          align: "right",
          image: { key: "studio/vase-in-sunlight.jpg", caption: "One object on each table" },
          text: {
            heading: "One thing on the table",
            body: "Every table carries a single glazed piece rather than a centrepiece: small enough to talk across, coloured enough to be remembered.",
          },
        },
      ],
    },
    {
      slug: "concrete-and-wool",
      title: "Concrete and Wool",
      kind: "concept_study",
      category: "residential",
      status: "published",
      position: 30,
      summary: "A city apartment where raw structure meets soft, hand-made surfaces.",
      introduction:
        "An apartment high above a city, with a concrete frame that should stay visible. The study keeps the structure honest and brings warmth in at the scale of the hand: wool underfoot, upholstery with texture, small lights that give the corners a purpose.",
      premise: "A high-rise apartment with exposed concrete beams and floor-to-ceiling glass.",
      year: null,
      location: null,
      materials: ["Board-marked concrete", "Hand-knotted wool", "Blackened steel", "Sage limewash"],
      services: ["interior-architecture", "interior-design"],
      related: [],
      publication: null,
      cover: { key: "studio/concrete-apartment-corner.jpg" },
      spreads: [
        {
          layout: "offset",
          align: "right",
          image: { key: "studio/lamp-on-sage-wall.jpg", caption: "Sage limewash" },
          text: {
            heading: "Colour from the wall",
            body: "Against grey structure, one wall is washed in sage. It is the only strong colour in the plan, and it changes through the day as the light moves around the building.",
          },
        },
        {
          layout: "pair",
          images: [
            { key: "studio/wall-light-blue-plaster.jpg", caption: "A wall light by the door" },
            { key: "studio/side-table-and-sofa.jpg", caption: "Texture at arm's reach" },
          ],
        },
        {
          layout: "text",
          text: {
            heading: "Underfoot",
            body: "Hard floors run throughout, softened room by room with wool rugs sized to the furniture they hold, never to the room's edges.",
          },
        },
      ],
    },
    {
      slug: "thresholds",
      title: "Thresholds",
      kind: "concept_study",
      category: "interior-architecture",
      status: "published",
      position: 40,
      summary: "The moments between rooms: stairs, doors and openings.",
      introduction:
        "Much of a building is experienced in passing. This study collects the transitions that make a sequence of rooms feel considered: a stair that draws the eye upward, doors that open a view rather than a gap, windows that frame what lies outside.",
      premise: "A sequence of rooms in a period house, read through its stairs, doors and windows.",
      year: null,
      location: null,
      materials: ["Painted panelling", "Pale pine boards", "Lime render", "Wrought iron"],
      services: ["interior-architecture", "space-planning"],
      related: [],
      publication: null,
      cover: { key: "studio/spiral-stair.jpg" },
      spreads: [
        {
          layout: "full",
          image: { key: "studio/double-doors-white-room.jpg", caption: "Doors that open a view" },
        },
        {
          layout: "offset",
          align: "left",
          image: { key: "studio/arched-window.jpg", caption: "An arched window" },
          text: {
            heading: "Framing",
            body: "Openings are proportioned as pictures before they are sized as holes. An arch, a deep reveal, a door set on the axis of the next room: each one decides what is seen first.",
          },
        },
        {
          layout: "offset",
          align: "right",
          image: {
            key: "studio/open-window-bedroom.jpg",
            caption: "Morning through an open window",
          },
        },
      ],
    },
    {
      slug: "light-on-concrete",
      title: "Light on Concrete",
      kind: "concept_study",
      category: "material-study",
      status: "published",
      position: 50,
      summary: "Daylight, shadow and raw surfaces, studied before any finish is chosen.",
      introduction:
        "This study looks at how hard daylight falls on raw concrete and plaster before any finish is chosen: louvres that turn a floor into stripes, a corner that catches a single bright band, a window grille that draws on a wall.",
      premise: "How shadow can be designed as deliberately as the surfaces it falls on.",
      year: null,
      location: null,
      materials: ["Raw concrete", "Lime plaster", "Steel louvres", "Polished screed"],
      services: ["interior-architecture", "interior-design"],
      related: [],
      publication: null,
      cover: { key: "studio/chairs-in-striped-light.jpg" },
      spreads: [
        {
          layout: "pair",
          images: [
            { key: "studio/light-on-concrete.jpg", caption: "One band of light" },
            { key: "studio/window-shadows-wall.jpg", caption: "A grille drawn on plaster" },
          ],
        },
        {
          layout: "full",
          image: { key: "studio/concrete-shadows.jpg", caption: "Railing shadows, raw concrete" },
        },
        {
          layout: "offset",
          align: "left",
          image: { key: "studio/sunlit-room-with-tree.jpg", caption: "Low sun, a white room" },
          text: {
            heading: "Shadow as material",
            body: "A plain white wall becomes the richest surface in a room when something stands between it and the sun. The study treats planting, screens and window bars as instruments for drawing with light.",
          },
        },
      ],
    },
  ],
};
