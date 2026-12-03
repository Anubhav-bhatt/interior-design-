import { describe, expect, it } from "vitest";

import type { Variant } from "~/lib/catalog/types";
import { selectVariant } from "~/lib/catalog/variants";

import colourStudy from "./fixtures/api/product-colour-study.json";
import plainWeave from "./fixtures/api/product-plain-weave.json";
import soldOut from "./fixtures/api/product-sold-out.json";

const study = colourStudy.data.variants as Variant[];
const weave = plainWeave.data.variants as Variant[];
const sold = soldOut.data.variants as Variant[];

function variant(overrides: Partial<Variant> & { sku: string }): Variant {
  return {
    id: overrides.sku,
    color: { name: "Chalk", family: "ivory", hex: null },
    shape: "rectangle",
    widthMm: 1600,
    lengthMm: 2300,
    price: { currency: "INR", amountPaise: 100_000 },
    availability: "in_stock",
    lowStock: false,
    ...overrides,
  };
}

describe("selectVariant", () => {
  it("defaults to the first variant that is in stock", () => {
    expect(selectVariant(study, null).selected.sku).toBe("SYN-STUDY-MOSS-160X230");
    expect(selectVariant(study, null).requestedVariantMissing).toBe(false);
  });

  it("defaults to the first variant when nothing is in stock", () => {
    const selection = selectVariant(sold, null);

    expect(selection.selected.sku).toBe("SYN-SOLD-ASH-160X230");
    expect(selection.selected.availability).toBe("out_of_stock");
  });

  it("selects the requested SKU with that variant's own price and availability", () => {
    const { selected } = selectVariant(weave, "SYN-PLAIN-CHALK-160X230");

    expect(selected.sku).toBe("SYN-PLAIN-CHALK-160X230");
    expect(selected.price.amountPaise).toBe(7_800_000);
    expect(selected.availability).toBe("out_of_stock");
  });

  it.each([
    "SYN-DOES-NOT-EXIST",
    "SYN-STUDY-INDIGO-160X230", // exists in the database, but unpublished: the API never sends it
    "syn-study-moss-160x230",
    "'; DROP TABLE products;--",
    "",
    "A".repeat(200),
  ])("falls back safely and says so for the unusable SKU %j", (requested) => {
    const selection = selectVariant(study, requested);

    expect(selection.selected.sku).toBe("SYN-STUDY-MOSS-160X230");
    expect(selection.requestedVariantMissing).toBe(true);
  });

  it("offers each colour once, pointing at that colour's SKU", () => {
    const { colors } = selectVariant(study, "SYN-STUDY-CLAY-160X230");

    expect(colors.map((color) => [color.name, color.sku, color.selected])).toEqual([
      ["Moss", "SYN-STUDY-MOSS-160X230", false],
      ["Clay", "SYN-STUDY-CLAY-160X230", true],
      ["Slate", "SYN-STUDY-SLATE-160X230", false],
    ]);
  });

  it("offers each size once, with the availability of the variant it selects", () => {
    const { sizes } = selectVariant(weave, null);

    expect(sizes.map((size) => [size.widthMm, size.lengthMm, size.sku, size.availability])).toEqual(
      [
        [1200, 1800, "SYN-PLAIN-CHALK-120X180", "in_stock"],
        [1600, 2300, "SYN-PLAIN-CHALK-160X230", "out_of_stock"],
        [2000, 3000, "SYN-PLAIN-CHALK-200X300", "in_stock"],
      ],
    );
    expect(sizes.filter((size) => size.selected)).toHaveLength(1);
  });

  it("treats shape as part of the size", () => {
    const { sizes } = selectVariant(sold, null);

    expect(sizes.map((size) => size.key)).toEqual([
      "rectangle:1600x2300",
      "round:2000x2000",
      "rectangle:2400x3400",
    ]);
  });

  describe("when not every colour comes in every size", () => {
    const variants = [
      variant({ sku: "IVORY-S", widthMm: 1200, lengthMm: 1800 }),
      variant({ sku: "IVORY-L", widthMm: 2000, lengthMm: 3000 }),
      variant({
        sku: "MOSS-S",
        widthMm: 1200,
        lengthMm: 1800,
        color: { name: "Moss", family: "green", hex: "#5b6b4f" },
      }),
    ];

    it("marks a size that the selected colour is not made in, instead of linking to another colour", () => {
      const { sizes } = selectVariant(variants, "MOSS-S");

      expect(sizes.map((size) => [size.key, size.sku])).toEqual([
        ["rectangle:1200x1800", "MOSS-S"],
        ["rectangle:2000x3000", null],
      ]);
      expect(sizes[1]?.availability).toBeNull();
    });

    it("keeps the chosen size when switching colour, where that colour has it", () => {
      const { colors } = selectVariant(variants, "IVORY-S");

      expect(colors.find((color) => color.name === "Moss")?.sku).toBe("MOSS-S");
    });

    it("falls back to an available size when the other colour lacks the chosen one", () => {
      const { colors } = selectVariant(variants, "IVORY-L");

      expect(colors.find((color) => color.name === "Moss")?.sku).toBe("MOSS-S");
      expect(colors.find((color) => color.name === "Moss")?.hex).toBe("#5b6b4f");
    });
  });
});
