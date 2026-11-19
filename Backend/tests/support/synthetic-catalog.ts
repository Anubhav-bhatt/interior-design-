/*
 * SYNTHETIC FIXTURES. None of this is real merchandise: every product,
 * collection, price and image key below is invented for testing, and every
 * name says so. Slugs and SKUs carry a `synthetic` / `SYN` prefix so the rows
 * can never be mistaken for, or collide with, a real catalogue.
 *
 * The set is deliberately small and covers each catalogue rule once:
 *
 *   synthetic-plain-weave        standard, three sizes
 *   synthetic-colour-study       standard, three colours + one draft colour, five media, two collections
 *   synthetic-one-of-a-kind      unique piece: one variant, one unit
 *   synthetic-paused-runner      published but not offered for sale ("unavailable")
 *   synthetic-sold-out           offered for sale with no stock, plus a stocked variant that is paused
 *   synthetic-draft-design       draft product (hidden)
 *   synthetic-archived           archived product (hidden)
 *   synthetic-no-public-variant  published, but its only variant is a draft (hidden)
 */
import { eq, inArray } from "drizzle-orm";

import type { Orm } from "../../src/db/database.ts";
import {
  categories,
  collections,
  inventoryLevels,
  materials,
  productCollections,
  productMaterials,
  productMedia,
  products,
  productVariants,
} from "../../src/db/schema/index.ts";

/** Public products, in the order the listing returns them (newest published first). */
export const PUBLIC_PRODUCT_SLUGS = [
  "synthetic-sold-out",
  "synthetic-paused-runner",
  "synthetic-one-of-a-kind",
  "synthetic-colour-study",
  "synthetic-plain-weave",
] as const;

export const HIDDEN_PRODUCT_SLUGS = [
  "synthetic-draft-design",
  "synthetic-archived",
  "synthetic-no-public-variant",
] as const;

const day = (n: number): Date => new Date(Date.UTC(2026, 0, 10 + n));

const NOTE = "Synthetic test fixture. Not real merchandise.";

/**
 * Inserts the fixture set in one transaction. Does nothing if it is already
 * present, and never updates or deletes existing rows.
 */
export async function seedSyntheticCatalog(orm: Orm): Promise<"seeded" | "already-present"> {
  return orm.transaction(async (tx) => {
    const existing = await tx
      .select({ id: products.id })
      .from(products)
      .where(eq(products.slug, "synthetic-plain-weave"))
      .limit(1);
    if (existing.length > 0) return "already-present";

    // Vocabulary rows may legitimately exist already; reuse them.
    await tx
      .insert(materials)
      .values([
        { slug: "wool", name: "Wool" },
        { slug: "silk", name: "Silk" },
        { slug: "jute", name: "Jute" },
        { slug: "cotton", name: "Cotton" },
      ])
      .onConflictDoNothing({ target: materials.slug });
    const materialIds = Object.fromEntries(
      (
        await tx
          .select({ slug: materials.slug, id: materials.id })
          .from(materials)
          .where(inArray(materials.slug, ["wool", "silk", "jute", "cotton"]))
      ).map((row) => [row.slug, row.id]),
    ) as Record<"wool" | "silk" | "jute" | "cotton", string>;

    const [rugs] = await tx
      .insert(categories)
      .values({ slug: "synthetic-rugs", name: "Synthetic Rugs (test fixture)" })
      .returning({ id: categories.id });
    const [runners] = await tx
      .insert(categories)
      .values({
        slug: "synthetic-runners",
        name: "Synthetic Runners (test fixture)",
        parentId: rugs?.id,
        position: 1,
      })
      .returning({ id: categories.id });

    const insertedCollections = await tx
      .insert(collections)
      .values([
        {
          slug: "synthetic-monsoon-edit",
          name: "Synthetic Monsoon Edit (test fixture)",
          description: NOTE,
          status: "published",
          publishedAt: day(0),
          position: 0,
        },
        {
          slug: "synthetic-studio-neutrals",
          name: "Synthetic Studio Neutrals (test fixture)",
          description: NOTE,
          status: "published",
          publishedAt: day(0),
          position: 1,
        },
        {
          slug: "synthetic-unreleased-edit",
          name: "Synthetic Unreleased Edit (test fixture)",
          description: NOTE,
          status: "draft",
          position: 2,
        },
      ])
      .returning({ slug: collections.slug, id: collections.id });
    const collectionIds = Object.fromEntries(insertedCollections.map((row) => [row.slug, row.id]));

    const insertedProducts = await tx
      .insert(products)
      .values([
        {
          slug: "synthetic-plain-weave",
          name: "Synthetic Plain Weave (test fixture)",
          description: NOTE,
          productType: "standard",
          status: "published",
          publishedAt: day(1),
          categoryId: rugs?.id,
          construction: "flat_weave",
          thicknessMm: 6,
        },
        {
          slug: "synthetic-colour-study",
          name: "Synthetic Colour Study (test fixture)",
          description: NOTE,
          productType: "standard",
          status: "published",
          publishedAt: day(2),
          categoryId: rugs?.id,
          construction: "hand_tufted",
          pileHeightMm: 12,
          thicknessMm: 18,
        },
        {
          slug: "synthetic-one-of-a-kind",
          name: "Synthetic One of a Kind (test fixture)",
          description: NOTE,
          productType: "one_of_a_kind",
          status: "published",
          publishedAt: day(3),
          categoryId: rugs?.id,
          construction: "hand_knotted",
          pileHeightMm: 8,
          thicknessMm: 12,
        },
        {
          slug: "synthetic-paused-runner",
          name: "Synthetic Paused Runner (test fixture)",
          description: NOTE,
          productType: "standard",
          status: "published",
          publishedAt: day(4),
          categoryId: runners?.id,
          construction: "hand_loomed",
        },
        {
          slug: "synthetic-sold-out",
          name: "Synthetic Sold Out (test fixture)",
          description: NOTE,
          productType: "standard",
          status: "published",
          publishedAt: day(5),
        },
        {
          slug: "synthetic-draft-design",
          name: "Synthetic Draft Design (test fixture)",
          description: NOTE,
          productType: "standard",
          status: "draft",
        },
        {
          slug: "synthetic-archived",
          name: "Synthetic Archived (test fixture)",
          description: NOTE,
          productType: "standard",
          status: "archived",
          publishedAt: day(0),
        },
        {
          slug: "synthetic-no-public-variant",
          name: "Synthetic No Public Variant (test fixture)",
          description: NOTE,
          productType: "standard",
          status: "published",
          publishedAt: day(6),
        },
      ])
      .returning({ slug: products.slug, id: products.id });
    const productId = (slug: string): string => {
      const found = insertedProducts.find((row) => row.slug === slug);
      if (found === undefined) throw new Error(`Fixture product ${slug} was not inserted`);
      return found.id;
    };

    const rectangle = { shape: "rectangle", status: "published" } as const;
    const insertedVariants = await tx
      .insert(productVariants)
      .values([
        // Plain weave: one colour, three sizes.
        ...(
          [
            ["SYN-PLAIN-CHALK-120X180", 1200, 1800, 4_800_000],
            ["SYN-PLAIN-CHALK-160X230", 1600, 2300, 7_800_000],
            ["SYN-PLAIN-CHALK-200X300", 2000, 3000, 12_500_000],
          ] as const
        ).map(([sku, widthMm, lengthMm, pricePaise], position) => ({
          ...rectangle,
          productId: productId("synthetic-plain-weave"),
          productType: "standard" as const,
          sku,
          colorName: "Chalk",
          colorFamily: "ivory" as const,
          colorHex: "#f2efe8",
          widthMm,
          lengthMm,
          pricePaise,
          position,
        })),
        // Colour study: one size, three public colours and one draft colour.
        ...(
          [
            ["SYN-STUDY-MOSS-160X230", "Moss", "green", "published", 9_600_000],
            ["SYN-STUDY-CLAY-160X230", "Clay", "brown", "published", 9_600_000],
            ["SYN-STUDY-SLATE-160X230", "Slate", "grey", "published", 9_600_000],
            ["SYN-STUDY-INDIGO-160X230", "Indigo", "blue", "draft", 9_900_000],
          ] as const
        ).map(([sku, colorName, colorFamily, status, pricePaise], position) => ({
          shape: "rectangle" as const,
          status,
          productId: productId("synthetic-colour-study"),
          productType: "standard" as const,
          sku,
          colorName,
          colorFamily,
          widthMm: 1600,
          lengthMm: 2300,
          pricePaise,
          position,
        })),
        {
          ...rectangle,
          productId: productId("synthetic-one-of-a-kind"),
          productType: "one_of_a_kind",
          sku: "SYN-OOAK-0001",
          colorName: "Madder Field",
          colorFamily: "red",
          widthMm: 2470,
          lengthMm: 3390,
          pricePaise: 42_500_000,
        },
        {
          productId: productId("synthetic-paused-runner"),
          productType: "standard",
          sku: "SYN-RUNNER-OAT-080X300",
          status: "published",
          salesStatus: "paused",
          colorName: "Oat",
          colorFamily: "beige",
          shape: "runner",
          widthMm: 800,
          lengthMm: 3000,
          pricePaise: 3_600_000,
        },
        {
          ...rectangle,
          productId: productId("synthetic-sold-out"),
          productType: "standard",
          sku: "SYN-SOLD-ASH-160X230",
          colorName: "Ash",
          colorFamily: "grey",
          widthMm: 1600,
          lengthMm: 2300,
          pricePaise: 6_400_000,
        },
        {
          // No inventory row at all: must also read as out of stock.
          shape: "round",
          status: "published",
          productId: productId("synthetic-sold-out"),
          productType: "standard",
          sku: "SYN-SOLD-ASH-200R",
          colorName: "Ash",
          colorFamily: "grey",
          widthMm: 2000,
          lengthMm: 2000,
          pricePaise: 7_100_000,
          position: 1,
        },
        {
          // In stock but paused: its stock must not make the product look purchasable.
          ...rectangle,
          productId: productId("synthetic-sold-out"),
          productType: "standard",
          sku: "SYN-SOLD-ASH-240X340",
          salesStatus: "paused",
          colorName: "Ash",
          colorFamily: "grey",
          widthMm: 2400,
          lengthMm: 3400,
          pricePaise: 11_200_000,
          position: 2,
        },
        // Hidden products still have published, in-stock variants, to prove
        // that the product's own status is what hides them.
        ...(["synthetic-draft-design", "synthetic-archived"] as const).map((slug, index) => ({
          ...rectangle,
          productId: productId(slug),
          productType: "standard" as const,
          sku: `SYN-HIDDEN-000${index + 1}`,
          colorName: "Hidden",
          colorFamily: "black" as const,
          widthMm: 1600,
          lengthMm: 2300,
          pricePaise: 5_000_000,
        })),
        {
          shape: "rectangle",
          status: "draft",
          productId: productId("synthetic-no-public-variant"),
          productType: "standard",
          sku: "SYN-HIDDEN-0003",
          colorName: "Hidden",
          colorFamily: "black",
          widthMm: 1600,
          lengthMm: 2300,
          pricePaise: 5_000_000,
        },
      ])
      .returning({
        sku: productVariants.sku,
        id: productVariants.id,
        productType: productVariants.productType,
      });
    const variant = (sku: string) => {
      const found = insertedVariants.find((row) => row.sku === sku);
      if (found === undefined) throw new Error(`Fixture variant ${sku} was not inserted`);
      return found;
    };

    const stock: Record<string, number> = {
      "SYN-PLAIN-CHALK-120X180": 4,
      "SYN-PLAIN-CHALK-160X230": 0,
      "SYN-PLAIN-CHALK-200X300": 2,
      "SYN-STUDY-MOSS-160X230": 3,
      "SYN-STUDY-CLAY-160X230": 3,
      "SYN-STUDY-SLATE-160X230": 3,
      "SYN-STUDY-INDIGO-160X230": 3,
      "SYN-OOAK-0001": 1,
      "SYN-RUNNER-OAT-080X300": 5,
      "SYN-SOLD-ASH-160X230": 0,
      "SYN-SOLD-ASH-240X340": 5,
      "SYN-HIDDEN-0001": 9,
      "SYN-HIDDEN-0002": 9,
      "SYN-HIDDEN-0003": 9,
    };
    await tx.insert(inventoryLevels).values(
      Object.entries(stock).map(([sku, onHand]) => ({
        variantId: variant(sku).id,
        productType: variant(sku).productType,
        onHand,
      })),
    );

    const image = (productSlug: string, file: string, position: number, alt: string) => ({
      productId: productId(productSlug),
      mediaType: "image" as const,
      storageKey: `synthetic/${productSlug}/${file}`,
      altText: `Synthetic placeholder: ${alt}`,
      widthPx: 2400,
      heightPx: 3000,
      position,
    });
    await tx.insert(productMedia).values([
      image("synthetic-plain-weave", "front.jpg", 0, "plain weave, front view"),
      image("synthetic-colour-study", "front.jpg", 0, "colour study, front view"),
      {
        ...image("synthetic-colour-study", "moss.jpg", 1, "colour study in Moss"),
        variantId: variant("SYN-STUDY-MOSS-160X230").id,
      },
      {
        // Belongs to the draft colour, so it must never be served.
        ...image("synthetic-colour-study", "indigo.jpg", 2, "colour study in Indigo"),
        variantId: variant("SYN-STUDY-INDIGO-160X230").id,
      },
      {
        productId: productId("synthetic-colour-study"),
        mediaType: "video",
        storageKey: "synthetic/synthetic-colour-study/texture.mp4",
        altText: "Synthetic placeholder: colour study, texture in motion",
        position: 3,
      },
      image("synthetic-colour-study", "detail.jpg", 4, "colour study, pile detail"),
      image("synthetic-one-of-a-kind", "front.jpg", 0, "one of a kind, front view"),
      image("synthetic-one-of-a-kind", "detail.jpg", 1, "one of a kind, knot detail"),
      image("synthetic-draft-design", "front.jpg", 0, "draft design, front view"),
    ]);

    await tx.insert(productMaterials).values([
      {
        productId: productId("synthetic-plain-weave"),
        materialId: materialIds.wool,
        percentage: 100,
      },
      {
        productId: productId("synthetic-colour-study"),
        materialId: materialIds.wool,
        percentage: 80,
      },
      {
        productId: productId("synthetic-colour-study"),
        materialId: materialIds.silk,
        percentage: 20,
        position: 1,
      },
      { productId: productId("synthetic-one-of-a-kind"), materialId: materialIds.wool },
      {
        productId: productId("synthetic-paused-runner"),
        materialId: materialIds.jute,
        percentage: 100,
      },
    ]);

    const link = (productSlug: string, collectionSlug: string, position: number) => {
      const collectionId = collectionIds[collectionSlug];
      if (collectionId === undefined)
        throw new Error(`Fixture collection ${collectionSlug} missing`);
      return { productId: productId(productSlug), collectionId, position };
    };
    await tx
      .insert(productCollections)
      .values([
        link("synthetic-plain-weave", "synthetic-monsoon-edit", 0),
        link("synthetic-colour-study", "synthetic-monsoon-edit", 1),
        link("synthetic-draft-design", "synthetic-monsoon-edit", 2),
        link("synthetic-sold-out", "synthetic-monsoon-edit", 3),
        link("synthetic-colour-study", "synthetic-studio-neutrals", 0),
        link("synthetic-one-of-a-kind", "synthetic-studio-neutrals", 1),
        link("synthetic-colour-study", "synthetic-unreleased-edit", 0),
      ]);

    return "seeded";
  });
}
