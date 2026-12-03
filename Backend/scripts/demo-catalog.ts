/*
 * THE DEMONSTRATION CATALOGUE. None of this is merchandise.
 *
 * Forty-eight invented pieces in six categories, so the shop can be shown to a
 * prospective client as a customer would see it. Every name, price, size and
 * stock level is made up for that purpose, and every image is an original
 * computer-generated picture of a shape that has never been made (see
 * Frontend/media/renders). Nothing here states a maker, a material, an origin
 * or a claim: colour names describe what the picture looks like.
 *
 * Rows can never be mistaken for, or collide with, a real catalogue: product,
 * category and collection slugs start with `demo-`, SKUs with `DEMO-`, and the
 * storefront labels anything so named. They are written to the isolated
 * database `carpet_commerce_demo` (see demo.ts); to the local development
 * database, beside its test fixtures, when asked to (see seed-demo-catalog.ts);
 * or to a disposable one. Never to anything else.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { sql, type SQL } from "drizzle-orm";

import type { Orm } from "../src/db/database.ts";
import {
  categories,
  collections,
  inventoryLevels,
  productCollections,
  productMedia,
  products,
  productVariants,
} from "../src/db/schema/index.ts";

export const DEMO_SLUG_PREFIX = "demo-";
export const DEMO_SKU_PREFIX = "DEMO-";

type Family = (typeof productVariants.$inferInsert)["colorFamily"];
type Shape = (typeof productVariants.$inferInsert)["shape"];

interface Colour {
  /** Names the colour's image: `demo/pieces/<piece>-<key>.jpg`. */
  key: string;
  name: string;
  family: Family;
  hex: string;
}

interface Size {
  shape: Shape;
  widthMm: number;
  lengthMm: number;
  rupees: number;
}

export interface DemoPiece {
  slug: string;
  name: string;
  category: DemoCategory;
  description: string;
  colours: Colour[];
  sizes: Size[];
  collections: DemoCollection[];
  type: "standard" | "one_of_a_kind";
  /** Units of each variant, in order of colour then size; the last value repeats. */
  stock: number[];
  /** Colours shown but not offered for sale. */
  paused: string[];
}

export const DEMO_CATEGORIES = {
  furniture: "Furniture",
  lighting: "Lighting",
  rugs: "Rugs and carpets",
  decor: "Decor and objects",
  soft: "Soft furnishings",
  art: "Art and accessories",
} as const;
export type DemoCategory = keyof typeof DEMO_CATEGORIES;

const CATEGORY_SLUG: Record<DemoCategory, string> = {
  furniture: "demo-furniture",
  lighting: "demo-lighting",
  rugs: "demo-rugs-and-carpets",
  decor: "demo-decor-and-objects",
  soft: "demo-soft-furnishings",
  art: "demo-art-and-accessories",
};

/** `lead` is the piece each collection opens with, and so its cover: never the same one twice. */
export const DEMO_COLLECTIONS = {
  quiet: {
    slug: "demo-the-quiet-room",
    name: "The Quiet Room",
    description: "Pale, textured pieces for a room that asks very little of you.",
    lead: "demo-ovale-lounge-chair",
  },
  earth: {
    slug: "demo-earth-and-ember",
    name: "Earth and Ember",
    description: "Clay, rust and dark timber tones, gathered around a low light.",
    lead: "demo-handled-vessel",
  },
  evening: {
    slug: "demo-after-dark",
    name: "After Dark",
    description: "Lamps, brass tones and ink, chosen for the hours after sunset.",
    lead: "demo-arc-floor-lamp",
  },
  geometry: {
    slug: "demo-soft-geometry",
    name: "Soft Geometry",
    description: "Arcs, discs and cylinders: simple forms that sit easily together.",
    lead: "demo-plinth-coffee-table",
  },
} as const;
export type DemoCollection = keyof typeof DEMO_COLLECTIONS;

/** Colour families and swatches, by image key. A key means the same colour wherever it is used. */
const COLOURS: Record<string, [name: string, family: Family, hex: string]> = {
  amber: ["Amber", "orange", "#c9803c"],
  black: ["Black", "black", "#252422"],
  bone: ["Bone", "ivory", "#d8cfbf"],
  "brass-tone": ["Brass tone", "yellow", "#a98750"],
  "bronze-tone": ["Bronze tone", "brown", "#6b4d30"],
  chalk: ["Chalk", "ivory", "#e6dfd2"],
  charcoal: ["Charcoal", "grey", "#45423f"],
  "charcoal-tone": ["Charcoal tone", "grey", "#5f5c57"],
  clay: ["Clay", "orange", "#935a3e"],
  dune: ["Dune", "beige", "#c29a6c"],
  dusk: ["Dusk", "beige", "#b7a791"],
  ecru: ["Ecru", "beige", "#d8ccb6"],
  estuary: ["Estuary", "grey", "#7f9290"],
  flax: ["Flax", "beige", "#c6b596"],
  forest: ["Forest", "green", "#3e4a3b"],
  graphite: ["Graphite", "black", "#34332f"],
  "graphite-tone": ["Graphite tone", "grey", "#6b6761"],
  indigo: ["Indigo", "blue", "#33425a"],
  ink: ["Ink", "black", "#2f302f"],
  ivory: ["Ivory", "ivory", "#e2dacb"],
  lichen: ["Lichen", "green", "#a3a68d"],
  madder: ["Madder", "red", "#6a2420"],
  "mixed-stone-tones": ["Mixed stone tones", "multicolour", "#8f897e"],
  moss: ["Moss", "green", "#585d41"],
  natural: ["Natural", "beige", "#d5c9b3"],
  oat: ["Oat", "beige", "#d9ccb6"],
  "oak-tone": ["Oak tone", "brown", "#bb9163"],
  olive: ["Olive", "green", "#5f644d"],
  opal: ["Opal", "ivory", "#f2eadc"],
  oxblood: ["Oxblood", "red", "#6e2f2b"],
  "plaster-white": ["Plaster white", "ivory", "#e8e1d4"],
  "rose-clay": ["Rose clay", "pink", "#a06b57"],
  rust: ["Rust", "orange", "#86452b"],
  sage: ["Sage", "green", "#767d66"],
  sand: ["Sand", "beige", "#cdbca0"],
  sanguine: ["Sanguine", "red", "#984e38"],
  slate: ["Slate", "grey", "#70767a"],
  "smoked-oak-tone": ["Smoked oak tone", "brown", "#6b4a31"],
  stone: ["Stone", "grey", "#a89e8e"],
  storm: ["Storm", "grey", "#70777a"],
  terracotta: ["Terracotta", "orange", "#83503a"],
  tobacco: ["Tobacco", "brown", "#7d5b3f"],
  "travertine-tone": ["Travertine tone", "beige", "#d5c5aa"],
  "walnut-tone": ["Walnut tone", "brown", "#6a4630"],
  "warm-white": ["Warm white", "ivory", "#f2e9d8"],
};

const rectangle = (widthCm: number, lengthCm: number, rupees: number): Size => ({
  shape: "rectangle",
  widthMm: widthCm * 10,
  lengthMm: lengthCm * 10,
  rupees,
});
const square = (cm: number, rupees: number): Size => ({
  shape: "square",
  widthMm: cm * 10,
  lengthMm: cm * 10,
  rupees,
});
const round = (cm: number, rupees: number): Size => ({ ...square(cm, rupees), shape: "round" });
const runner = (widthCm: number, lengthCm: number, rupees: number): Size => ({
  ...rectangle(widthCm, lengthCm, rupees),
  shape: "runner",
});

function piece(
  category: DemoCategory,
  name: string,
  description: string,
  colours: string[],
  sizes: Size[],
  collections: DemoCollection[],
  {
    stock = [8],
    paused = [],
    type = "standard",
  }: { stock?: number[]; paused?: string[]; type?: DemoPiece["type"] } = {},
): DemoPiece {
  return {
    slug: `${DEMO_SLUG_PREFIX}${name.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-")}`,
    name,
    category,
    description,
    colours: colours.map((key) => {
      const colour = COLOURS[key];
      if (colour === undefined) throw new Error(`${name}: unknown colour "${key}"`);
      return { key, name: colour[0], family: colour[1], hex: colour[2] };
    }),
    sizes,
    collections,
    type,
    stock,
    paused,
  };
}

/** Within each category, in the order a customer meets them. */
export const DEMO_PIECES: readonly DemoPiece[] = [
  // Furniture
  piece(
    "furniture",
    "Ovale Lounge Chair",
    "One continuous curve makes the back and both arms, on a low round base. Seat height 42 cm; overall height 74 cm.",
    ["oat", "moss", "clay"],
    [rectangle(118, 104, 128_000)],
    ["quiet", "geometry"],
    { stock: [6, 2, 5] },
  ),
  piece(
    "furniture",
    "Plinth Coffee Table",
    "A round top resting on three squat columns. Height 36 cm.",
    ["travertine-tone", "graphite-tone"],
    [round(104, 86_000)],
    ["quiet", "geometry"],
    { stock: [4, 3] },
  ),
  piece(
    "furniture",
    "Marl Sofa",
    "Three deep seats between rounded arms, raised on a recessed plinth. Seat height 44 cm; overall height 82 cm.",
    ["oat", "slate"],
    [rectangle(236, 94, 248_000)],
    ["quiet", "evening"],
    { stock: [3, 5] },
  ),
  piece(
    "furniture",
    "Channel Armchair",
    "Upright channels wrap a deep, round seat that sits close to the floor. Overall height 78 cm.",
    ["terracotta", "ivory", "forest"],
    [rectangle(100, 96, 96_000)],
    ["earth", "geometry"],
    { stock: [7, 0, 4] },
  ),
  piece(
    "furniture",
    "Span Console",
    "A single arch carries a slim top. Height 81 cm.",
    ["oak-tone", "walnut-tone"],
    [rectangle(156, 40, 74_000)],
    ["geometry", "earth"],
  ),
  piece(
    "furniture",
    "Arc Dining Chair",
    "A bent rail becomes the back and the arms, over a padded seat. Seat height 47 cm; overall height 78 cm.",
    ["oak-tone", "black"],
    [rectangle(54, 50, 24_500)],
    ["quiet", "evening"],
    { stock: [24, 16] },
  ),
  piece(
    "furniture",
    "Slab Dining Table",
    "A long top with rounded ends, on two reeded drums. Height 75 cm.",
    ["oak-tone", "walnut-tone"],
    [rectangle(224, 96, 164_000), rectangle(280, 100, 198_000)],
    ["quiet"],
    { stock: [4, 2, 3, 0] },
  ),
  piece(
    "furniture",
    "Halo Side Table",
    "A drawn-in waist between a wide foot and a soft-edged top. Height 50 cm.",
    ["bone", "ink", "terracotta"],
    [round(45, 18_500)],
    ["earth", "geometry"],
    { stock: [9, 12, 6] },
  ),
  piece(
    "furniture",
    "Rolled Bench",
    "A long cushion finished at each end with a soft roll, on two solid legs. Height 49 cm.",
    ["oat", "forest"],
    [rectangle(149, 50, 58_000)],
    ["quiet"],
  ),
  piece(
    "furniture",
    "Carved Stool",
    "An hourglass form with a gently dished seat. Height 43 cm.",
    ["smoked-oak-tone"],
    [round(36, 16_800)],
    ["earth"],
    { stock: [1] },
  ),

  // Lighting
  piece(
    "lighting",
    "Arc Floor Lamp",
    "A thin stem rises from a heavy round base and bends to hold a globe. Height 188 cm.",
    ["brass-tone", "black"],
    [rectangle(140, 40, 46_000)],
    ["evening", "geometry"],
    { stock: [5, 2] },
  ),
  piece(
    "lighting",
    "Moon Pendant",
    "A ribbed shade that glows evenly, like a moon seen through cloud.",
    ["warm-white"],
    [round(40, 14_500), round(60, 21_000), round(80, 32_000)],
    ["quiet", "evening"],
    { stock: [14, 9, 0] },
  ),
  piece(
    "lighting",
    "Mushroom Table Lamp",
    "A domed shade over a flared foot, lit from within. Height 46 cm.",
    ["opal", "amber", "terracotta"],
    [round(39, 19_800)],
    ["evening", "earth"],
    { stock: [10, 3, 6] },
  ),
  piece(
    "lighting",
    "Dome Pendant",
    "A deep dome that keeps its light low over a table.",
    ["chalk", "olive", "black"],
    [round(52, 17_500)],
    ["geometry"],
  ),
  piece(
    "lighting",
    "Column Table Lamp",
    "A tall rounded body beneath a straight, wide shade. Height 68 cm.",
    ["chalk", "ink"],
    [round(41, 22_000)],
    ["quiet"],
  ),
  piece(
    "lighting",
    "Cone Wall Light",
    "Two cones, back to back, send light up and down the wall.",
    ["brass-tone", "black"],
    [rectangle(15, 34, 12_800)],
    ["evening", "geometry"],
    { stock: [11, 0] },
  ),
  piece(
    "lighting",
    "Tall Shade Floor Lamp",
    "A plain shade on a slender stem. Height 160 cm.",
    ["black", "brass-tone"],
    [round(47, 28_500)],
    ["evening"],
  ),
  piece(
    "lighting",
    "Disc Wall Light",
    "A shallow dish that lights the wall around it.",
    ["plaster-white", "terracotta"],
    [round(39, 15_200)],
    ["quiet", "earth"],
    { stock: [0] },
  ),

  // Rugs and carpets
  piece(
    "rugs",
    "Tide Rug",
    "Slow bands of tone, like the line the sea leaves on sand.",
    ["sand", "slate"],
    [rectangle(160, 230, 68_000), rectangle(200, 300, 104_000), rectangle(240, 340, 138_000)],
    ["quiet"],
    { stock: [6, 4, 2, 5, 3, 0] },
  ),
  piece(
    "rugs",
    "Form Rug",
    "Large overlapping shapes and one wandering line.",
    ["clay", "ink"],
    [rectangle(160, 230, 72_000), rectangle(200, 300, 112_000)],
    ["geometry", "earth"],
  ),
  piece(
    "rugs",
    "Field Rug",
    "A plain ground with a deep, uneven texture.",
    ["ivory", "stone", "olive"],
    [rectangle(160, 230, 54_000), rectangle(200, 300, 84_000)],
    ["quiet"],
  ),
  piece(
    "rugs",
    "Court Rug",
    "A medallion, corner pieces and a running border, drawn after traditional layouts.",
    ["madder", "indigo"],
    [rectangle(160, 240, 88_000), rectangle(200, 300, 136_000), rectangle(250, 350, 198_000)],
    ["earth"],
    { stock: [2, 1, 1, 3, 2, 0] },
  ),
  piece(
    "rugs",
    "Moon Rug",
    "One crescent on a round ground.",
    ["dusk", "lichen"],
    [round(200, 76_000), round(250, 114_000)],
    ["geometry", "quiet"],
  ),
  piece(
    "rugs",
    "Ledger Rug",
    "Narrow and broad stripes in an irregular rhythm, with a short fringe.",
    ["natural", "indigo"],
    [rectangle(160, 230, 42_000), rectangle(200, 300, 64_000)],
    ["quiet"],
  ),
  piece(
    "rugs",
    "Garden Rug",
    "A quiet field inside a border of vines and small flowers.",
    ["sage", "rose-clay"],
    [rectangle(160, 240, 82_000), rectangle(200, 300, 126_000)],
    ["earth"],
  ),
  piece(
    "rugs",
    "Passage Runner",
    "A line of diamonds for a corridor or the side of a bed.",
    ["rust", "charcoal"],
    [runner(80, 260, 32_000), runner(80, 320, 38_500)],
    ["earth", "evening"],
    { stock: [5, 2, 4] },
  ),

  // Decor and objects
  piece(
    "decor",
    "Shoulder Vase",
    "A full shoulder narrowing to a small foot and a short neck. Height 45 cm.",
    ["chalk", "clay", "ink"],
    [round(31, 8_600)],
    ["quiet", "earth"],
    { stock: [15, 8, 3] },
  ),
  piece(
    "decor",
    "Knot Object",
    "One unbroken loop, on a small dark plinth. Height 40 cm.",
    ["plaster-white", "bronze-tone"],
    [rectangle(30, 16, 14_200)],
    ["geometry", "evening"],
  ),
  piece(
    "decor",
    "Arch Mirror",
    "A full-length arch that leans against the wall.",
    ["oak-tone", "black"],
    [rectangle(80, 180, 39_500)],
    ["geometry", "quiet"],
    { stock: [4, 0] },
  ),
  piece(
    "decor",
    "Handled Vessel",
    "A rounded body with two small handles. Height 40 cm.",
    ["terracotta", "chalk"],
    [rectangle(30, 28, 9_800)],
    ["earth"],
  ),
  piece(
    "decor",
    "Wide Bowl",
    "A shallow bowl on a narrow foot. Height 11 cm.",
    ["sand", "ink"],
    [round(43, 7_400)],
    ["quiet", "evening"],
  ),
  piece(
    "decor",
    "Balance Sculpture",
    "Four forms, each resting on the one below. Height 44 cm.",
    ["mixed-stone-tones"],
    [rectangle(27, 22, 26_000)],
    ["geometry"],
    { type: "one_of_a_kind", stock: [1] },
  ),
  piece(
    "decor",
    "Bottle Vase Pair",
    "One tall and one low, sold together. Heights 49 cm and 26 cm.",
    ["bone", "olive"],
    [rectangle(34, 22, 7_900)],
    ["quiet"],
  ),
  piece(
    "decor",
    "Round Mirror",
    "A thin rim around a plain disc.",
    ["brass-tone", "black"],
    [round(80, 24_500)],
    ["evening", "geometry"],
  ),
  piece(
    "decor",
    "Pebble Trays",
    "Two soft-edged trays, sold as a pair.",
    ["travertine-tone", "charcoal-tone"],
    [rectangle(34, 23, 6_800)],
    ["geometry"],
    { stock: [12, 9] },
  ),

  // Soft furnishings
  piece(
    "soft",
    "Plain Cushion",
    "A square cushion with a narrow piped edge.",
    ["natural", "olive", "rust", "ink"],
    [square(50, 3_400)],
    ["quiet", "earth"],
    { stock: [40, 26, 2, 18] },
  ),
  piece(
    "soft",
    "Fringed Throw",
    "A generous throw with a hand-length fringe at both ends.",
    ["oat", "olive", "clay"],
    [rectangle(130, 180, 7_200)],
    ["quiet", "earth"],
  ),
  piece(
    "soft",
    "Floor Pouf",
    "A low, segmented seat with a looped texture. Height 36 cm.",
    ["ecru", "rust", "charcoal"],
    [round(65, 12_400)],
    ["geometry", "earth"],
    { stock: [7, 5, 3] },
  ),
  piece(
    "soft",
    "Drape Panel",
    "A single full panel, hung from small rings.",
    ["ivory", "flax"],
    [rectangle(130, 230, 9_400), rectangle(130, 270, 10_800)],
    ["quiet"],
  ),
  piece(
    "soft",
    "Ribbed Cushion",
    "A long cushion in a fine raised rib.",
    ["ecru", "tobacco"],
    [rectangle(60, 40, 3_800)],
    ["quiet"],
  ),
  piece(
    "soft",
    "Waffle Throw",
    "A deep grid texture that folds softly.",
    ["chalk", "storm"],
    [rectangle(130, 180, 6_400), rectangle(220, 240, 10_600)],
    ["quiet", "evening"],
    { stock: [16, 8, 12, 2] },
  ),
  piece(
    "soft",
    "Bolster",
    "A firm round bolster with a contrasting edge.",
    ["sand", "forest"],
    [rectangle(80, 21, 5_200)],
    ["quiet"],
    { stock: [10], paused: ["forest"] },
  ),

  // Art and accessories
  piece(
    "art",
    "Horizon Print",
    "Five bands of tone, from pale sky to dark ground. Framed.",
    ["dune", "estuary"],
    [rectangle(70, 100, 16_500)],
    ["earth", "quiet"],
  ),
  piece(
    "art",
    "Candle Trio",
    "Three slender holders at three heights, sold as a set. Candles are not included.",
    ["brass-tone", "black"],
    [rectangle(35, 15, 8_900)],
    ["evening"],
    { stock: [9, 3] },
  ),
  piece(
    "art",
    "Forms Print",
    "Cut-paper shapes in balance, with a deep mount. Framed.",
    ["clay", "ink"],
    [rectangle(70, 100, 17_800)],
    ["geometry"],
  ),
  piece(
    "art",
    "Lidded Box",
    "A glossy box with a fine line where the lid begins. Height 13 cm.",
    ["bone", "forest", "oxblood"],
    [rectangle(26, 18, 7_600)],
    ["evening", "earth"],
    { stock: [8, 2, 6] },
  ),
  piece(
    "art",
    "Line Drawing",
    "Twenty strokes that lean, cross and settle. Framed.",
    ["graphite", "sanguine"],
    [rectangle(60, 80, 14_800)],
    ["quiet", "geometry"],
  ),
  piece(
    "art",
    "Gallery Frame Set",
    "Three frames with deep mounts, to hang as a group.",
    ["oak-tone", "black"],
    [rectangle(50, 70, 12_600)],
    ["quiet"],
  ),
];

// ---------------------------------------------------------------------------
// Images
// ---------------------------------------------------------------------------

export const RENDERS_PATH = path.resolve(import.meta.dirname, "../../Frontend/media/renders.json");

export interface DemoImage {
  key: string;
  alt: string;
  width: number;
  height: number;
}

/** The storage keys of a piece in one colour: the whole piece, then a closer view. */
export function imageKeys(slug: string, colour: string): [whole: string, detail: string] {
  const stem = `demo/pieces/${slug.slice(DEMO_SLUG_PREFIX.length)}-${colour}`;
  return [`${stem}.jpg`, `${stem}-detail.jpg`];
}

/** Every built image of a demonstration piece, by storage key. */
export function readDemoImages(file: string = RENDERS_PATH): Map<string, DemoImage> {
  const renders = JSON.parse(readFileSync(file, "utf8")) as {
    assets: { key: string; alt: string; generated?: { width: number; height: number } }[];
  };
  return new Map(
    renders.assets.flatMap(({ key, alt, generated }) =>
      generated === undefined
        ? []
        : [[key, { key, alt, width: generated.width, height: generated.height }] as const],
    ),
  );
}

// ---------------------------------------------------------------------------
// Seed
// ---------------------------------------------------------------------------

export interface DemoVariant {
  sku: string;
  colour: Colour;
  size: Size;
  onHand: number;
  paused: boolean;
}

/** Every variant of a piece, in order of colour then size. */
export function variantsOf(item: DemoPiece): DemoVariant[] {
  const all = item.colours.flatMap((colour) => item.sizes.map((size) => ({ colour, size })));
  return all.map(({ colour, size }, index) => ({
    sku: [
      DEMO_SKU_PREFIX.slice(0, -1),
      item.slug.slice(DEMO_SLUG_PREFIX.length),
      colour.key,
      `${size.widthMm / 10}x${size.lengthMm / 10}`,
    ]
      .join("-")
      .toUpperCase(),
    colour,
    size,
    onHand: item.stock[index] ?? item.stock.at(-1) ?? 0,
    paused: item.paused.includes(colour.key),
  }));
}

/**
 * The shop's opening order: one piece of each category in turn, so the first
 * screen shows the range rather than ten chairs.
 */
export function openingOrder(): DemoPiece[] {
  const byCategory = (Object.keys(DEMO_CATEGORIES) as DemoCategory[]).map((category) =>
    DEMO_PIECES.filter((item) => item.category === category),
  );
  const longest = Math.max(...byCategory.map((items) => items.length));
  return Array.from({ length: longest }, (_, index) =>
    byCategory.flatMap((items) => items[index] ?? []),
  ).flat();
}

export interface DemoSeedResult {
  outcome: "seeded" | "already-present";
  products: number;
  variants: number;
  images: number;
}

export interface DemoCatalogOptions {
  /**
   * How the slugs of products that may already be there begin: the test
   * fixtures of a development database. None by default, so that the
   * demonstration is never mixed with anything else by accident.
   */
  beside?: string;
}

type Transaction = Parameters<Parameters<Orm["transaction"]>[0]>[0];

const CATALOGUE_TABLES = [
  "products",
  "product_variants",
  "inventory_levels",
  "product_media",
  "product_materials",
  "product_collections",
  "product_search",
  "collections",
  "categories",
  "materials",
] as const;
export type CatalogueTable = (typeof CATALOGUE_TABLES)[number];

/** Which rows of a table (`t`) are the demonstration's own. */
function own(table: CatalogueTable): SQL {
  const product = sql`SELECT id FROM products WHERE slug LIKE 'demo-%'`;
  switch (table) {
    case "products":
    case "collections":
    case "categories":
      return sql`t.slug LIKE 'demo-%'`;
    case "materials":
      return sql`false`;
    case "inventory_levels":
      return sql`t.variant_id IN (SELECT id FROM product_variants WHERE product_id IN (${product}))`;
    default:
      return sql`t.product_id IN (${product})`;
  }
}

interface Census {
  own: number;
  others: number;
  /** A digest of every value in every other row: equal only while none has changed. */
  fingerprint: string;
}

async function takeCensus(tx: Transaction): Promise<Record<CatalogueTable, Census>> {
  const entries: [CatalogueTable, Census][] = [];
  for (const table of CATALOGUE_TABLES) {
    const mine = own(table);
    const { rows } = await tx.execute<{ own: number; others: number; fingerprint: string }>(sql`
      SELECT count(*) FILTER (WHERE ${mine})::integer AS own,
             count(*) FILTER (WHERE NOT ${mine})::integer AS others,
             md5(coalesce(string_agg(t::text, E'\n' ORDER BY t::text) FILTER (WHERE NOT ${mine}), ''))
               AS fingerprint
      FROM ${sql.identifier(table)} t`);
    const row = rows[0];
    if (row === undefined) throw new Error(`${table} could not be counted`);
    entries.push([table, { own: row.own, others: row.others, fingerprint: row.fingerprint }]);
  }
  return Object.fromEntries(entries) as Record<CatalogueTable, Census>;
}

/** The rows the whole catalogue is made of. */
export function demoRows(
  images: ReadonlyMap<string, DemoImage> = readDemoImages(),
): Record<CatalogueTable, number> {
  const variants = DEMO_PIECES.flatMap((item) =>
    variantsOf(item).map(
      ({ colour }) => imageKeys(item.slug, colour.key).filter((key) => images.has(key)).length,
    ),
  );
  return {
    products: DEMO_PIECES.length,
    product_variants: variants.length,
    inventory_levels: variants.length,
    product_media: variants.reduce((total, count) => total + count, 0),
    product_materials: 0,
    product_collections: DEMO_PIECES.reduce((total, item) => total + item.collections.length, 0),
    // Written by the database's own triggers.
    product_search: DEMO_PIECES.length,
    collections: Object.keys(DEMO_COLLECTIONS).length,
    categories: Object.keys(DEMO_CATEGORIES).length,
    materials: 0,
  };
}

/** Whether the catalogue is there, whole. Throws when it is there in part, or when it must not be added. */
async function isPresent(
  tx: Transaction,
  images: ReadonlyMap<string, DemoImage>,
  { beside }: DemoCatalogOptions,
): Promise<boolean> {
  const missing = DEMO_PIECES.flatMap((item) =>
    item.colours
      .map((colour) => imageKeys(item.slug, colour.key)[0])
      .filter((key) => !images.has(key)),
  );
  if (missing.length > 0) {
    throw new Error(
      `Not seeded: ${missing.length} demonstration images are not built, for example ${missing[0] ?? ""} (npm run media:build).`,
    );
  }

  const slugs = (await tx.select({ slug: products.slug }).from(products)).map((row) => row.slug);
  const pieces = new Set(slugs.filter((slug) => slug.startsWith(DEMO_SLUG_PREFIX)));
  const foreign = slugs.filter(
    (slug) => !pieces.has(slug) && (beside === undefined || !slug.startsWith(beside)),
  );
  if (foreign.length > 0) {
    throw new Error(
      `Not seeded: this database holds ${foreign.length} products that are not demonstration pieces${beside === undefined ? "" : " or test fixtures"}.`,
    );
  }
  const absent = DEMO_PIECES.filter((item) => !pieces.has(item.slug));
  if (absent.length > 0 && pieces.size > 0) {
    throw new Error(
      `Not seeded: ${pieces.size} demonstration pieces are there but ${absent.length} are not, for example ${absent[0]?.slug ?? ""}. Nothing was changed.`,
    );
  }
  return absent.length === 0;
}

export interface DemoCatalogPlan {
  present: boolean;
  /** Rows there now that are not the demonstration's own, by table. */
  others: Record<CatalogueTable, number>;
  /** Rows that seeding would add, by table. */
  adds: Record<CatalogueTable, number>;
}

/** What seeding would do. Reads only, in a transaction that cannot write. */
export async function planDemoCatalog(
  orm: Orm,
  images: ReadonlyMap<string, DemoImage> = readDemoImages(),
  options: DemoCatalogOptions = {},
): Promise<DemoCatalogPlan> {
  return orm.transaction(
    async (tx) => {
      const present = await isPresent(tx, images, options);
      const census = await takeCensus(tx);
      const adds = demoRows(images);
      const by = (value: (table: CatalogueTable) => number) =>
        Object.fromEntries(CATALOGUE_TABLES.map((table) => [table, value(table)])) as Record<
          CatalogueTable,
          number
        >;
      return {
        present,
        others: by((table) => census[table].others),
        adds: by((table) => (present ? 0 : adds[table])),
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

/** Arbitrary constant: one seeding at a time. */
const SEED_LOCK = 7_203_114_011;

/**
 * Inserts the demonstration catalogue in one transaction. Does nothing when it
 * is already there, and refuses a database that holds any other product, apart
 * from those `beside` allows. It never updates or deletes: before it commits it
 * checks that every row already there is unchanged and that exactly the rows
 * expected were added, and otherwise rolls everything back.
 */
export async function seedDemoCatalog(
  orm: Orm,
  images: ReadonlyMap<string, DemoImage> = readDemoImages(),
  options: DemoCatalogOptions = {},
): Promise<DemoSeedResult> {
  return orm.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${SEED_LOCK})`);
    if (await isPresent(tx, images, options)) {
      return {
        outcome: "already-present",
        products: DEMO_PIECES.length,
        variants: 0,
        images: 0,
      };
    }
    const before = await takeCensus(tx);
    // Beside other rows they share the first place, so that none of those has to move:
    // ties are read by name, which puts these ahead of "Synthetic …".
    const place = (position: number): number => (options.beside === undefined ? position : 0);

    const categoryRows = await tx
      .insert(categories)
      .values(
        (Object.keys(DEMO_CATEGORIES) as DemoCategory[]).map((key, position) => ({
          slug: CATEGORY_SLUG[key],
          name: DEMO_CATEGORIES[key],
          position: place(position),
        })),
      )
      .returning({ id: categories.id, slug: categories.slug });
    const categoryId = new Map(categoryRows.map((row) => [row.slug, row.id]));

    const collectionKeys = Object.keys(DEMO_COLLECTIONS) as DemoCollection[];
    const collectionRows = await tx
      .insert(collections)
      .values(
        collectionKeys.map((key, position) => ({
          ...DEMO_COLLECTIONS[key],
          status: "published" as const,
          publishedAt: sql`now()`,
          position: place(position),
        })),
      )
      .returning({ id: collections.id, slug: collections.slug });
    const collectionId = new Map(collectionRows.map((row) => [row.slug, row.id]));

    const ordered = openingOrder();
    const newest = Date.now();
    const result: DemoSeedResult = { outcome: "seeded", products: 0, variants: 0, images: 0 };
    const placed = new Map<DemoCollection, number>();

    for (const [index, item] of ordered.entries()) {
      const [product] = await tx
        .insert(products)
        .values({
          slug: item.slug,
          name: item.name,
          description: item.description,
          productType: item.type,
          status: "published",
          // The shop opens with the newest first; a minute apart keeps the curated order.
          publishedAt: new Date(newest - index * 60_000),
          categoryId: categoryId.get(CATEGORY_SLUG[item.category]),
          // No construction, pile, thickness or material: nothing has been made to verify.
        })
        .returning({ id: products.id });
      if (product === undefined) throw new Error(`${item.slug} was not inserted`);
      result.products += 1;

      const variants = variantsOf(item);
      const rows = await tx
        .insert(productVariants)
        .values(
          variants.map(({ sku, colour, size, paused }, position) => ({
            productId: product.id,
            productType: item.type,
            sku,
            status: "published" as const,
            salesStatus: paused ? ("paused" as const) : ("active" as const),
            colorName: colour.name,
            colorFamily: colour.family,
            colorHex: colour.hex,
            shape: size.shape,
            widthMm: size.widthMm,
            lengthMm: size.lengthMm,
            pricePaise: size.rupees * 100,
            position,
          })),
        )
        .returning({ id: productVariants.id, sku: productVariants.sku });
      const variantId = new Map(rows.map((row) => [row.sku, row.id]));
      result.variants += rows.length;

      const idOf = (sku: string): string => {
        const id = variantId.get(sku);
        if (id === undefined) throw new Error(`${sku} was not inserted`);
        return id;
      };
      await tx.insert(inventoryLevels).values(
        variants.map(({ sku, onHand }) => ({
          variantId: idOf(sku),
          productType: item.type,
          onHand,
        })),
      );

      // Each variant shows its own colour. The product's first image is its first colour's.
      const media = variants.flatMap(({ sku, colour }) =>
        imageKeys(item.slug, colour.key).flatMap((key, view) => {
          // The whole piece is always there (checked above); a closer view may not be.
          const image = images.get(key);
          if (image === undefined) return [];
          return [
            {
              productId: product.id,
              variantId: idOf(sku),
              mediaType: "image" as const,
              storageKey: key,
              altText: image.alt,
              widthPx: image.width,
              heightPx: image.height,
              position: item.colours.indexOf(colour) * 2 + view,
            },
          ];
        }),
      );
      await tx.insert(productMedia).values(media);
      result.images += media.length;

      await tx.insert(productCollections).values(
        item.collections.map((key) => {
          const id = collectionId.get(DEMO_COLLECTIONS[key].slug);
          if (id === undefined) throw new Error(`Collection ${key} was not inserted`);
          if (item.slug === DEMO_COLLECTIONS[key].lead) {
            return { productId: product.id, collectionId: id, position: 0 };
          }
          const position = (placed.get(key) ?? 0) + 1;
          placed.set(key, position);
          return { productId: product.id, collectionId: id, position };
        }),
      );
    }

    const after = await takeCensus(tx);
    const expected = demoRows(images);
    for (const table of CATALOGUE_TABLES) {
      if (
        after[table].others !== before[table].others ||
        after[table].fingerprint !== before[table].fingerprint
      ) {
        throw new Error(`Rolled back: rows already in ${table} would have changed.`);
      }
      const added = after[table].own - before[table].own;
      if (added !== expected[table]) {
        throw new Error(
          `Rolled back: ${added} rows were added to ${table}, not ${expected[table]}.`,
        );
      }
    }
    return result;
  });
}
