import { describe, expect, it } from "vitest";

import { loadServerConfig } from "~/lib/config.server";
import { breadcrumbStructuredData, originFrom, pageMeta, productStructuredData } from "~/lib/seo";

const origin = "https://example.test";

describe("pageMeta", () => {
  const meta = pageMeta({
    title: "Shop all rugs",
    description: "Every rug.",
    origin,
    path: "/shop",
  });

  it("sets the title, description and exactly one canonical URL", () => {
    // Phase 08: the site's name is now the studio's (still a placeholder), not "Working Title Rugs".
    expect(meta).toContainEqual({ title: "Shop all rugs — Working Title Studio" });
    expect(meta).toContainEqual({ name: "description", content: "Every rug." });
    expect(meta.filter((tag) => "rel" in tag && tag.rel === "canonical")).toEqual([
      { tagName: "link", rel: "canonical", href: "https://example.test/shop" },
    ]);
  });

  it("is indexable by default and noindex only when asked", () => {
    expect(meta.some((tag) => "name" in tag && tag.name === "robots")).toBe(false);
    expect(
      pageMeta({ title: "t", description: "d", origin, path: "/shop", noIndex: true }),
    ).toContainEqual({ name: "robots", content: "noindex, follow" });
  });
});

describe("originFrom", () => {
  it("reads the origin supplied by the root loader", () => {
    expect(originFrom([{ id: "root", loaderData: { origin } }, { id: "routes/shop" }])).toBe(
      origin,
    );
  });

  it("is empty rather than wrong when the root loader failed", () => {
    expect(originFrom([{ id: "root" }, undefined])).toBe("");
  });
});

describe("structured data", () => {
  it("lists breadcrumbs in order with absolute URLs", () => {
    const tag = breadcrumbStructuredData(origin, [
      { name: "Shop", path: "/shop" },
      { name: "Plain Weave", path: "/products/plain-weave" },
    ]);

    expect(tag).toEqual({
      "script:ld+json": {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Shop", item: "https://example.test/shop" },
          {
            "@type": "ListItem",
            position: 2,
            name: "Plain Weave",
            item: "https://example.test/products/plain-weave",
          },
        ],
      },
    });
  });

  const product = {
    origin,
    slug: "plain-weave",
    name: "Plain Weave",
    description: "A flat weave.",
    price: { fromPaise: 4_800_000, toPaise: 12_500_050 },
    variantCount: 3,
    availability: "in_stock" as "in_stock" | "out_of_stock" | "unavailable",
    images: [] as string[],
  };
  const data = (overrides: Partial<typeof product> = {}) =>
    (
      productStructuredData({ ...product, ...overrides }) as {
        "script:ld+json": Record<string, unknown>;
      }
    )["script:ld+json"];

  it("states only what the catalogue states: name, price range in INR and stock", () => {
    expect(data()).toEqual({
      "@context": "https://schema.org",
      "@type": "Product",
      name: "Plain Weave",
      description: "A flat weave.",
      url: "https://example.test/products/plain-weave",
      offers: {
        "@type": "AggregateOffer",
        priceCurrency: "INR",
        lowPrice: "48000.00",
        highPrice: "125000.50",
        offerCount: 3,
        availability: "https://schema.org/InStock",
      },
    });
  });

  it("never emits brand, rating, review, shipping or origin", () => {
    expect(JSON.stringify(data())).not.toMatch(/brand|rating|review|shipping|countryOfOrigin/i);
  });

  it("maps sold out, and makes no availability claim for a product that is not offered", () => {
    expect(
      (data({ availability: "out_of_stock" }).offers as Record<string, unknown>).availability,
    ).toBe("https://schema.org/OutOfStock");
    expect(data({ availability: "unavailable" }).offers).not.toHaveProperty("availability");
  });

  it("includes images only when real ones exist", () => {
    expect(data()).not.toHaveProperty("image");
    expect(data({ images: ["/images/products/plain-weave/front.w2400.webp"] }).image).toEqual([
      "https://example.test/images/products/plain-weave/front.w2400.webp",
    ]);
  });
});

describe("loadServerConfig", () => {
  it("has safe local defaults", () => {
    expect(loadServerConfig({})).toEqual({
      production: false,
      catalogApiUrl: "http://127.0.0.1:3001",
      catalogApiTimeoutMs: 4_000,
      siteUrl: null,
      media: { provider: "local" },
    });
  });

  it("requires an https SITE_URL in production, so the Host header never decides URLs", () => {
    expect(() => loadServerConfig({ NODE_ENV: "production" })).toThrow(
      /SITE_URL: Required in production/,
    );
    expect(() =>
      loadServerConfig({ NODE_ENV: "production", SITE_URL: "http://studio.example.com" }),
    ).toThrow(/SITE_URL: Must use https in production/);
    expect(() => loadServerConfig({ NODE_ENV: "production", SITE_URL: "not a url" })).toThrow(
      /SITE_URL/,
    );
    const live = loadServerConfig({
      NODE_ENV: "production",
      SITE_URL: "https://studio.example.com/",
    });
    expect(live).toMatchObject({ production: true, siteUrl: "https://studio.example.com" });
    // A production build previewed locally may use plain http on localhost only.
    expect(
      loadServerConfig({ NODE_ENV: "production", SITE_URL: "http://localhost:4173" }).siteUrl,
    ).toBe("http://localhost:4173");
    // Development keeps working without it.
    expect(loadServerConfig({ NODE_ENV: "development" }).siteUrl).toBeNull();
  });

  it("reduces URLs to their origin", () => {
    const config = loadServerConfig({
      CATALOG_API_URL: "http://api.internal:3001/some/path?x=1",
      SITE_URL: "https://www.example.in/",
    });

    expect(config.catalogApiUrl).toBe("http://api.internal:3001");
    expect(config.siteUrl).toBe("https://www.example.in");
  });

  it("rejects invalid values by name, without echoing them", () => {
    const attempt = () =>
      loadServerConfig({ CATALOG_API_URL: "ftp://user:hunter2@host", CATALOG_API_TIMEOUT_MS: "0" });

    expect(attempt).toThrow(/CATALOG_API_URL/);
    expect(attempt).toThrow(/CATALOG_API_TIMEOUT_MS/);
    expect(attempt).not.toThrow(/hunter2/);
  });

  it("requires a cloud name for the Cloudinary provider", () => {
    expect(() => loadServerConfig({ MEDIA_PROVIDER: "cloudinary" })).toThrow(
      /MEDIA_CLOUDINARY_CLOUD_NAME/,
    );
    expect(
      loadServerConfig({ MEDIA_PROVIDER: "cloudinary", MEDIA_CLOUDINARY_CLOUD_NAME: "demo" }).media,
    ).toEqual({ provider: "cloudinary", cloudName: "demo" });
  });
});
