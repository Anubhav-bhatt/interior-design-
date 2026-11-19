import { describe, expect, it } from "vitest";

import {
  describeProduct,
  formatInr,
  formatMaterials,
  formatPriceRange,
  formatSize,
  labelFor,
  summarise,
} from "~/lib/catalog/format";

describe("formatInr", () => {
  it.each([
    [0, "₹0"],
    [100, "₹1"],
    [99_900, "₹999"],
    [100_000, "₹1,000"],
    [4_800_000, "₹48,000"],
    [12_500_000, "₹1,25,000"],
    [42_500_000, "₹4,25,000"],
    [1_000_000_000, "₹1,00,00,000"],
    [9_876_543_210_123, "₹98,76,54,32,101.23"],
  ])("formats %d paise with Indian grouping as %s", (paise, expected) => {
    expect(formatInr(paise)).toBe(expected);
  });

  it("shows paise only when there are any", () => {
    expect(formatInr(4_800_050)).toBe("₹48,000.50");
    expect(formatInr(4_800_005)).toBe("₹48,000.05");
  });
});

describe("formatPriceRange", () => {
  it("states a single price plainly and a range as a starting price", () => {
    expect(formatPriceRange({ fromPaise: 9_600_000, toPaise: 9_600_000 })).toBe("₹96,000");
    expect(formatPriceRange({ fromPaise: 4_800_000, toPaise: 12_500_000 })).toBe("From ₹48,000");
  });
});

describe("formatSize", () => {
  it("gives width × length in centimetres and in feet and inches", () => {
    expect(formatSize({ shape: "rectangle", widthMm: 1600, lengthMm: 2300 })).toEqual({
      metric: "160 × 230 cm",
      imperial: "5′3″ × 7′7″",
    });
    expect(formatSize({ shape: "runner", widthMm: 800, lengthMm: 3000 })).toEqual({
      metric: "80 × 300 cm",
      imperial: "2′7″ × 9′10″",
    });
  });

  it("gives round pieces by diameter", () => {
    expect(formatSize({ shape: "round", widthMm: 2000, lengthMm: 2000 })).toEqual({
      metric: "Ø 200 cm",
      imperial: "Ø 6′7″",
    });
  });

  it("keeps half centimetres, drops zero inches, and carries twelve inches into a foot", () => {
    expect(formatSize({ shape: "rectangle", widthMm: 1255, lengthMm: 1829 }).metric).toBe(
      "125.5 × 182.9 cm",
    );
    expect(formatSize({ shape: "rectangle", widthMm: 1829, lengthMm: 3048 }).imperial).toBe(
      "6′ × 10′",
    );
    expect(formatSize({ shape: "rectangle", widthMm: 250, lengthMm: 3040 }).imperial).toBe(
      "10″ × 10′",
    );
  });
});

describe("labels and descriptors", () => {
  it("labels known vocabulary and degrades gracefully for values added later", () => {
    expect(labelFor("hand_knotted")).toBe("Hand-knotted");
    expect(labelFor("flat_weave")).toBe("Flat weave");
    expect(labelFor("rectangle")).toBe("Rectangle");
    expect(labelFor("some_new_weave")).toBe("Some new weave");
  });

  it("lists materials with percentages only where recorded", () => {
    const wool = { slug: "wool", name: "Wool", percentage: 80 };
    const silk = { slug: "silk", name: "Silk", percentage: 20 };

    expect(formatMaterials([wool, silk])).toBe("80% Wool, 20% Silk");
    expect(formatMaterials([{ ...wool, percentage: null }])).toBe("Wool");
    expect(formatMaterials([])).toBe("");
  });

  it("builds the card descriptor only from what is known", () => {
    const wool = { slug: "wool", name: "Wool", percentage: 100 };

    expect(describeProduct([wool], "flat_weave")).toBe("Wool · Flat weave");
    expect(describeProduct([wool], null)).toBe("Wool");
    expect(describeProduct([], "hand_tufted")).toBe("Hand-tufted");
    expect(describeProduct([], null)).toBeNull();
  });

  it("shortens long descriptions at a word boundary", () => {
    const long = "A considered rug. ".repeat(30);

    const summary = summarise(long);

    expect(summary.length).toBeLessThanOrEqual(155);
    expect(summary.endsWith("…")).toBe(true);
    expect(summarise("  Short   text. ")).toBe("Short text.");
  });
});
