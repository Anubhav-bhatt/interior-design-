import { readFileSync } from "node:fs";
import path from "node:path";

import { renderToString } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";

import { emptyState, parseDiscovery } from "~/lib/catalog/discovery";
import { toCardModel, toMatchedCardModel } from "~/lib/catalog/loaders.server";
import { productListResponseSchema, type Facets } from "~/lib/catalog/schemas.server";
import Shop, { meta, type ShopData } from "~/routes/shop";

const fixture = (file: string): unknown =>
  JSON.parse(readFileSync(path.resolve(import.meta.dirname, "fixtures/api", file), "utf8"));
const summaries = productListResponseSchema.parse(fixture("products.json")).data;
const cards = summaries.map(toCardModel);

const facets: Facets = {
  materials: [
    { value: "jute", label: "Jute", count: 1 },
    { value: "wool", label: "Wool", count: 3 },
  ],
  constructions: [{ value: "flat_weave", label: null, count: 1 }],
  categories: [],
  collections: [{ value: "synthetic-monsoon-edit", label: "Monsoon Edit", count: 3 }],
  colors: [{ value: "ivory", label: null, count: 1 }],
  shapes: [{ value: "rectangle", label: null, count: 4 }],
  availability: [{ value: "in_stock", label: null, count: 3 }],
  sizes: [{ value: "160x230", widthMm: 1600, lengthMm: 2300, count: 3 }],
  price: { currency: "INR", minPaise: 3_600_000, maxPaise: 42_500_000 },
};

function data(url: string, overrides: Partial<ShopData> = {}): ShopData {
  const { state, issues } = parseDiscovery(new URL(url, "http://x").searchParams);
  return {
    products: cards,
    cursor: null,
    nextCursor: null,
    fromStart: true,
    discovery: { state, issues, total: cards.length, facets },
    ...overrides,
  };
}

function render(url: string, loaderData: ShopData): string {
  const Stub = createRoutesStub([{ id: "page", path: "/shop", Component: Shop }]);
  return renderToString(
    <Stub initialEntries={[url]} hydrationData={{ loaderData: { page: loaderData } }} />,
  );
}

/** The checkbox for one filter value, whatever order React writes its attributes in. */
const checkbox = (html: string, name: string, value: string): string =>
  (html.match(/<input[^>]*>/g) ?? []).find(
    (tag) =>
      tag.includes('type="checkbox"') &&
      tag.includes(`name="${name}"`) &&
      tag.includes(`value="${value}"`),
  ) ?? "";

const text = (html: string): string =>
  html
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");

describe("/shop discovery, server-rendered", () => {
  it("renders a compact toolbar: count, Filter and Sort, with the drawer behind Filter", () => {
    const html = render("/shop", data("/shop"));

    expect(text(html)).toContain("5 pieces");
    expect(html).toMatch(/<button[^>]*popoverTarget="shop-filters"/i);
    expect(html).toMatch(
      /id="shop-filters"[^>]*popover="auto"|popover="auto"[^>]*id="shop-filters"/,
    );
    expect(html).toContain('<option value="price-asc">Lowest price</option>');
    expect(html).not.toContain('value="relevance"');
    // The drawer is a GET form that works without JavaScript.
    expect(html).toMatch(/<form[^>]*action="\/shop"[^>]*method="get"/);
    expect(checkbox(html, "material", "wool")).not.toBe("");
  });

  it("restores chosen filters from the URL: checked boxes, chips and a clear-all link", () => {
    const url = "/shop?material=wool&size=160x230&min_price=10000";
    const html = render(url, data(url));

    expect(checkbox(html, "material", "wool")).toContain('checked=""');
    expect(checkbox(html, "material", "jute")).not.toContain("checked");
    expect(html).toContain('aria-label="Remove filter: Wool"');
    expect(html).toContain('href="/shop?size=160x230&amp;min_price=10000"');
    expect(html).toContain('aria-label="Remove filter: From ₹10,000"');
    expect(text(html)).toContain("Clear all");
    // A chosen value with no matches stays visible so it can be undone.
    const unmatched = render("/shop?material=bamboo", data("/shop?material=bamboo"));
    expect(checkbox(unmatched, "material", "bamboo")).toContain('checked=""');
  });

  it("offers relevance while searching, and titles the page with the query", () => {
    const html = render("/shop?q=wool", data("/shop?q=wool"));

    expect(html).toContain("<h1");
    expect(text(html)).toContain("Results for “wool”");
    expect(html).toContain('<option value="relevance" selected="">Best match</option>');
  });

  it("keeps filters in Load more and in the restart link", () => {
    const url = "/shop?color=ivory";
    const html = render(url, data(url, { nextCursor: "abc" }));
    const later = render(`${url}&cursor=abc`, data(url, { cursor: "abc", fromStart: false }));

    expect(html).toContain('href="/shop?color=ivory&amp;cursor=abc"');
    expect(later).toContain('href="/shop?color=ivory"');
  });

  it("links a card to the variant that matched, at that variant's price", () => {
    const [summary] = summaries;
    if (summary === undefined) throw new Error("no fixture");
    const card = toMatchedCardModel(summary, {
      sku: "SYN-SOLD-ASH-160X230",
      price: { fromPaise: 6_400_000, toPaise: 6_400_000 },
    });
    const html = render("/shop?size=160x230", data("/shop?size=160x230", { products: [card] }));

    expect(html).toContain(`href="/products/${summary.slug}?variant=SYN-SOLD-ASH-160X230"`);
    expect(text(html)).toContain("₹64,000");
  });

  it("tells apart: no matches for filters, no matches for a search, an empty catalogue", () => {
    const filtered = render("/shop?material=wool", data("/shop?material=wool", { products: [] }));
    const searched = render("/shop?q=zzz", data("/shop?q=zzz", { products: [] }));
    const empty = render("/shop", data("/shop", { products: [] }));

    expect(text(filtered)).toContain("No pieces match these filters.");
    expect(text(filtered)).toContain("Clear all filters");
    expect(text(searched)).toContain("No pieces match “zzz”.");
    expect(text(empty)).toContain("The collection is being prepared.");
    expect(empty).not.toContain("shop-filters");
  });

  it("explains a link it could not fully apply, with a way to start again", () => {
    for (const [url, message] of [
      ["/shop?sort=popular", "Part of this link was not recognised and has been left out."],
      [`/shop?q=${"a".repeat(101)}`, "Searches are limited to 100 characters"],
      ["/shop?q=%3F%3F%3F", "A search needs at least one letter or number."],
    ] as const) {
      const html = render(url, data(url));
      expect(html, url).toContain('role="status"');
      expect(text(html), url).toContain(message);
      expect(text(html), url).toContain("Start again");
    }
    // Parameters the shop does not use (for example campaign tags) are ignored, not reported.
    expect(text(render("/shop?utm_source=x", data("/shop?utm_source=x")))).not.toContain(
      "Start again",
    );
  });

  it("indexes only the plain listing; every search, filter, order or cursor is noindex with /shop canonical", () => {
    const tags = (url: string, cursor: string | null = null) =>
      meta({
        loaderData: { ...data(url), cursor },
        matches: [{ id: "root", loaderData: { origin: "https://example.in" } }],
      } as unknown as Parameters<typeof meta>[0]);
    const robots = (descriptors: ReturnType<typeof tags>) =>
      descriptors.find((tag) => "name" in tag && tag.name === "robots");

    expect(robots(tags("/shop"))).toBeUndefined();
    for (const url of ["/shop?q=wool", "/shop?material=wool", "/shop?sort=price-asc"]) {
      expect(robots(tags(url)), url).toEqual({ name: "robots", content: "noindex, follow" });
      expect(tags(url)).toContainEqual({
        tagName: "link",
        rel: "canonical",
        href: "https://example.in/shop",
      });
    }
    expect(robots(tags("/shop", "abc"))).toEqual({ name: "robots", content: "noindex, follow" });
    expect(emptyState().q).toBe("");
  });
});
