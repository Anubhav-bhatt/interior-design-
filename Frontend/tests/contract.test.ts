import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  collectionDetailResponseSchema,
  collectionListResponseSchema,
  productDetailResponseSchema,
  productListResponseSchema,
} from "~/lib/catalog/schemas.server";
import { toCardModel } from "~/lib/catalog/loaders.server";

/*
 * The JSON files in fixtures/api are real responses, captured from the backend
 * running against PostgreSQL with the synthetic fixtures loaded. If the API's
 * shape changes, re-capturing them makes these tests fail until the frontend
 * contract is updated to match.
 */
const directory = path.resolve(import.meta.dirname, "fixtures/api");
const read = (file: string): unknown =>
  JSON.parse(readFileSync(path.join(directory, file), "utf8"));

const schemaFor = (file: string) => {
  if (file === "collections.json") return collectionListResponseSchema;
  if (file.startsWith("collection-")) return collectionDetailResponseSchema;
  if (file.startsWith("products")) return productListResponseSchema;
  return productDetailResponseSchema;
};

describe("frontend contract against captured API responses", () => {
  const files = readdirSync(directory).filter((file) => file.endsWith(".json"));

  it("has a fixture for every endpoint", () => {
    expect(files).toEqual(
      expect.arrayContaining([
        "products.json",
        "product-colour-study.json",
        "collections.json",
        "collection-monsoon.json",
      ]),
    );
  });

  it.each(files)("accepts %s exactly as the API sent it", (file) => {
    const result = schemaFor(file).safeParse(read(file));

    expect(result.error?.issues ?? []).toEqual([]);
  });

  it("keeps every field the pages use", () => {
    const list = productListResponseSchema.parse(read("products.json"));
    const detail = productDetailResponseSchema.parse(read("product-colour-study.json"));

    expect(Object.keys(list.data[0] ?? {}).sort()).toEqual([
      "availability",
      "colors",
      "construction",
      "id",
      "materials",
      "name",
      "price",
      "primaryImage",
      "productType",
      "slug",
      "variantCount",
    ]);
    expect(detail.data.variants[0]).toMatchObject({
      sku: "SYN-STUDY-MOSS-160X230",
      price: { currency: "INR", amountPaise: 9_600_000 },
      availability: "in_stock",
    });
    expect(list.page).toEqual({ limit: 24, hasMore: false, nextCursor: null });
  });
});

describe("toCardModel", () => {
  const { data } = productListResponseSchema.parse(read("products.json"));
  const card = (slug: string) => {
    const product = data.find((item) => item.slug === slug);
    if (product === undefined) throw new Error(`No fixture for ${slug}`);
    return toCardModel(product);
  };

  it("carries the API's price and availability through unchanged in meaning", () => {
    expect(card("synthetic-plain-weave")).toMatchObject({
      name: "Synthetic Plain Weave (test fixture)",
      descriptor: "Wool · Flat weave",
      priceText: "From ₹48,000",
      availability: "in_stock",
      oneOfAKind: false,
    });
    expect(card("synthetic-one-of-a-kind")).toMatchObject({
      priceText: "₹4,25,000",
      oneOfAKind: true,
    });
    expect(card("synthetic-sold-out").availability).toBe("out_of_stock");
    expect(card("synthetic-paused-runner").availability).toBe("unavailable");
  });

  it("falls back to the placeholder when a product's image file does not exist", () => {
    const weave = card("synthetic-plain-weave");

    expect(weave.image).toBeNull();
    expect(weave.imageAlt).toBe("Synthetic placeholder: plain weave, front view");
  });

  it("uses the product name as alternative text when there is no image record", () => {
    expect(card("synthetic-sold-out").imageAlt).toBe("Synthetic Sold Out (test fixture)");
  });

  it("does not send internal identifiers of the media to the browser", () => {
    expect(JSON.stringify(card("synthetic-plain-weave"))).not.toContain(
      "synthetic/synthetic-plain-weave",
    );
  });
});
