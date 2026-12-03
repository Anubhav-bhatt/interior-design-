import { Writable } from "node:stream";

import { eq } from "drizzle-orm";
import { pino } from "pino";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createApp } from "../../src/app.ts";
import { createCatalogRepository } from "../../src/db/repositories/catalog.repository.ts";
import { createCatalogService } from "../../src/modules/catalog/catalog.service.ts";

import { products, productVariants } from "../../src/db/schema/index.ts";
import { encodeCursor } from "../../src/modules/catalog/catalog.schemas.ts";
import type {
  CollectionDetailResponse,
  CollectionSummary,
  ItemResponse,
  ListResponse,
  ProductDetail,
  ProductSummary,
} from "../../src/modules/catalog/catalog.types.ts";
import {
  createCatalogApp,
  getJson,
  openTestDatabase,
  serve,
  type RunningApp,
  type TestDatabase,
} from "../support/integration.ts";
import {
  HIDDEN_PRODUCT_SLUGS,
  PUBLIC_PRODUCT_SLUGS,
  seedSyntheticCatalog,
} from "../support/synthetic-catalog.ts";

interface ErrorBody {
  error: { code: string; message: string; requestId: string; details?: { path: string }[] };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Words that only appear in internal columns or in fixtures that must stay hidden. */
const INTERNAL =
  /onHand|on_hand|reserved|salesStatus|sales_status|"status"|createdAt|updatedAt|publishedAt|position|Indigo|Hidden|unreleased|draft/i;

describe("public catalogue API", () => {
  let db: TestDatabase;
  let app: RunningApp;
  let api: string;

  beforeAll(async () => {
    db = await openTestDatabase("api");
    expect(await seedSyntheticCatalog(db.database.orm)).toBe("seeded");
    app = await serve(createCatalogApp(db.database));
    api = `${app.baseUrl}/api/v1`;
  });

  afterAll(async () => {
    await app.close();
    await db.close();
  });

  describe("GET /products", () => {
    it("lists published products, newest first, and nothing else", async () => {
      const { status, body } = await getJson<ListResponse<ProductSummary>>(`${api}/products`);

      expect(status).toBe(200);
      expect(body.data.map((product) => product.slug)).toEqual(PUBLIC_PRODUCT_SLUGS);
      expect(body.page).toEqual({ limit: 24, hasMore: false, nextCursor: null });
    });

    it("summarises a multi-size product with its price range, image and material", async () => {
      const { body } = await getJson<ListResponse<ProductSummary>>(`${api}/products`);
      const plainWeave = body.data.find((product) => product.slug === "synthetic-plain-weave");

      expect(plainWeave).toEqual({
        id: expect.stringMatching(UUID) as string,
        slug: "synthetic-plain-weave",
        name: "Synthetic Plain Weave (test fixture)",
        productType: "standard",
        construction: "flat_weave",
        materials: [{ slug: "wool", name: "Wool", percentage: 100 }],
        primaryImage: {
          assetKey: "synthetic/synthetic-plain-weave/front.jpg",
          alt: "Synthetic placeholder: plain weave, front view",
          widthPx: 2400,
          heightPx: 3000,
        },
        price: { currency: "INR", fromPaise: 4_800_000, toPaise: 12_500_000 },
        variantCount: 3,
        colors: ["Chalk"],
        availability: "in_stock",
      });
    });

    it("counts only published variants and colours", async () => {
      const { body } = await getJson<ListResponse<ProductSummary>>(`${api}/products`);
      const study = body.data.find((product) => product.slug === "synthetic-colour-study");

      expect(study?.variantCount).toBe(3);
      expect(study?.colors).toEqual(["Clay", "Moss", "Slate"]);
      expect(study?.price).toEqual({ currency: "INR", fromPaise: 9_600_000, toPaise: 9_600_000 });
      expect(study?.materials).toEqual([
        { slug: "wool", name: "Wool", percentage: 80 },
        { slug: "silk", name: "Silk", percentage: 20 },
      ]);
    });

    it("reports availability without revealing stock quantities", async () => {
      const { body } = await getJson<ListResponse<ProductSummary>>(`${api}/products`);
      const availability = Object.fromEntries(
        body.data.map((product) => [product.slug, product.availability]),
      );

      expect(availability).toEqual({
        "synthetic-sold-out": "out_of_stock",
        "synthetic-paused-runner": "unavailable",
        "synthetic-one-of-a-kind": "in_stock",
        "synthetic-colour-study": "in_stock",
        "synthetic-plain-weave": "in_stock",
      });
    });

    it("exposes only the documented fields", async () => {
      const { body, text } = await getJson<ListResponse<ProductSummary>>(`${api}/products`);

      for (const product of body.data) {
        expect(Object.keys(product).sort()).toEqual([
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
      }
      expect(text).not.toMatch(INTERNAL);
    });

    it("keeps the Phase 02 response headers", async () => {
      const { headers } = await getJson(`${api}/products`);

      expect(headers.get("x-request-id")).toMatch(UUID);
      expect(headers.get("x-content-type-options")).toBe("nosniff");
      expect(headers.get("content-security-policy")).toContain("default-src 'none'");
      expect(headers.get("x-powered-by")).toBeNull();
      expect(headers.get("access-control-allow-origin")).toBeNull();
    });
  });

  describe("pagination", () => {
    async function walk(path: string, limit: number): Promise<{ slugs: string[]; pages: number }> {
      const slugs: string[] = [];
      let cursor: string | null = null;
      let pages = 0;
      do {
        const query: string = cursor === null ? "" : `&cursor=${cursor}`;
        const { status, body } = await getJson<ListResponse<ProductSummary>>(
          `${api}${path}?limit=${limit}${query}`,
        );
        expect(status).toBe(200);
        expect(body.data.length).toBeLessThanOrEqual(limit);
        expect(body.page.hasMore).toBe(body.page.nextCursor !== null);
        slugs.push(...body.data.map((product) => product.slug));
        cursor = body.page.nextCursor;
        pages += 1;
      } while (cursor !== null);
      return { slugs, pages };
    }

    it("returns every product exactly once, in order, across pages of any size", async () => {
      for (const limit of [1, 2, 3, 5, 48]) {
        const { slugs, pages } = await walk("/products", limit);

        expect(slugs).toEqual(PUBLIC_PRODUCT_SLUGS);
        expect(pages).toBe(Math.ceil(PUBLIC_PRODUCT_SLUGS.length / limit));
      }
    });

    it("returns identical results when the same page is requested again", async () => {
      const first = await getJson<ListResponse<ProductSummary>>(`${api}/products?limit=2`);
      const again = await getJson<ListResponse<ProductSummary>>(`${api}/products?limit=2`);

      expect(again.body).toEqual(first.body);
    });

    it("neither repeats nor skips products when the catalogue changes between pages", async () => {
      const orm = db.database.orm;
      const first = await getJson<ListResponse<ProductSummary>>(`${api}/products?limit=2`);

      // A newer product is published while the client is between pages.
      const [added] = await orm
        .insert(products)
        .values({
          slug: "synthetic-published-mid-walk",
          name: "Synthetic Published Mid-Walk (test fixture)",
          productType: "standard",
          status: "published",
          publishedAt: new Date(Date.UTC(2026, 5, 1)),
        })
        .returning({ id: products.id });
      if (added === undefined) throw new Error("insert failed");
      await orm.insert(productVariants).values({
        productId: added.id,
        productType: "standard",
        sku: "SYN-MIDWALK-0001",
        status: "published",
        colorName: "Ash",
        colorFamily: "grey",
        shape: "rectangle",
        widthMm: 1600,
        lengthMm: 2300,
        pricePaise: 1_000_000,
      });

      try {
        const rest: string[] = [];
        let cursor = first.body.page.nextCursor;
        while (cursor !== null) {
          const page = await getJson<ListResponse<ProductSummary>>(
            `${api}/products?limit=2&cursor=${cursor}`,
          );
          rest.push(...page.body.data.map((product) => product.slug));
          cursor = page.body.page.nextCursor;
        }

        expect([...first.body.data.map((product) => product.slug), ...rest]).toEqual(
          PUBLIC_PRODUCT_SLUGS,
        );
      } finally {
        await orm.delete(productVariants).where(eq(productVariants.productId, added.id));
        await orm.delete(products).where(eq(products.id, added.id));
      }
    });

    it.each([
      ["limit=0", "limit"],
      ["limit=49", "limit"],
      ["limit=1000000", "limit"],
      ["limit=-1", "limit"],
      ["limit=1.5", "limit"],
      ["limit=abc", "limit"],
      ["limit=", "limit"],
      ["limit=1e1", "limit"],
      ["limit=10&limit=20", "limit"],
      ["cursor=not-a-cursor", "cursor"],
      ["cursor=", "cursor"],
      [`cursor=${"a".repeat(600)}`, "cursor"],
      ["sort=price", "(request)"],
      ["status=draft", "(request)"],
      ["offset=100", "(request)"],
    ])("rejects ?%s with a structured 400", async (query, path) => {
      const { status, body } = await getJson<ErrorBody>(`${api}/products?${query}`);

      expect(status).toBe(400);
      expect(body.error.code).toBe("VALIDATION_ERROR");
      expect(body.error.requestId).toMatch(UUID);
      expect(body.error.details?.map((detail) => detail.path)).toContain(path);
    });

    it("rejects a cursor issued by a different list or carrying invalid values", async () => {
      const id = "00000000-0000-7000-8000-000000000000";
      const cursors = [
        encodeCursor({ k: "c", p: 0, id }),
        encodeCursor({ k: "p", t: -1, id }),
        encodeCursor({ k: "p", t: 1.5, id }),
        encodeCursor({ k: "p", t: 0, id: "1; DROP TABLE products" }),
        encodeCursor({ k: "p", t: 0, id, extra: 1 }),
        Buffer.from("[1,2,3]").toString("base64url"),
      ];

      for (const cursor of cursors) {
        const { status, body } = await getJson<ErrorBody>(`${api}/products?cursor=${cursor}`);
        expect(status).toBe(400);
        expect(body.error.details).toEqual([
          { path: "cursor", message: "Not a valid cursor for this list" },
        ]);
      }
    });

    it("returns an empty final page for a cursor beyond the last product", async () => {
      const cursor = encodeCursor({ k: "p", t: 0, id: "00000000-0000-7000-8000-000000000000" });

      const { status, body } = await getJson<ListResponse<ProductSummary>>(
        `${api}/products?cursor=${cursor}`,
      );

      expect(status).toBe(200);
      expect(body).toEqual({ data: [], page: { limit: 24, hasMore: false, nextCursor: null } });
    });
  });

  describe("GET /products/:slug", () => {
    it("returns a product with its public variants, media and specifications", async () => {
      const { status, body } = await getJson<ItemResponse<ProductDetail>>(
        `${api}/products/synthetic-colour-study`,
      );
      const product = body.data;

      expect(status).toBe(200);
      expect(product).toMatchObject({
        slug: "synthetic-colour-study",
        name: "Synthetic Colour Study (test fixture)",
        productType: "standard",
        category: { slug: "synthetic-rugs", name: "Synthetic Rugs (test fixture)" },
        specifications: {
          construction: "hand_tufted",
          pileHeightMm: 12,
          thicknessMm: 18,
          materials: [
            { slug: "wool", name: "Wool", percentage: 80 },
            { slug: "silk", name: "Silk", percentage: 20 },
          ],
        },
        price: { currency: "INR", fromPaise: 9_600_000, toPaise: 9_600_000 },
        availability: "in_stock",
      });
    });

    it("identifies each variant by a stable id and SKU, and omits unpublished variants", async () => {
      const { body } = await getJson<ItemResponse<ProductDetail>>(
        `${api}/products/synthetic-colour-study`,
      );
      const { variants } = body.data;

      expect(variants.map((variant) => variant.sku)).toEqual([
        "SYN-STUDY-MOSS-160X230",
        "SYN-STUDY-CLAY-160X230",
        "SYN-STUDY-SLATE-160X230",
      ]);
      expect(variants[0]).toEqual({
        id: expect.stringMatching(UUID) as string,
        sku: "SYN-STUDY-MOSS-160X230",
        color: { name: "Moss", family: "green", hex: null },
        shape: "rectangle",
        widthMm: 1600,
        lengthMm: 2300,
        price: { currency: "INR", amountPaise: 9_600_000 },
        availability: "in_stock",
        // Three in stock: the customer is told only that few are left, never how many.
        lowStock: true,
      });
      expect(new Set(variants.map((variant) => variant.id)).size).toBe(3);

      const again = await getJson<ItemResponse<ProductDetail>>(
        `${api}/products/synthetic-colour-study`,
      );
      expect(again.body.data.variants.map((variant) => variant.id)).toEqual(
        variants.map((variant) => variant.id),
      );
    });

    it("returns media in display order, without media of unpublished variants", async () => {
      const { body } = await getJson<ItemResponse<ProductDetail>>(
        `${api}/products/synthetic-colour-study`,
      );
      const { media, variants } = body.data;
      const moss = variants.find((variant) => variant.sku === "SYN-STUDY-MOSS-160X230");

      expect(media.map((item) => [item.type, item.assetKey.split("/").at(-1)])).toEqual([
        ["image", "front.jpg"],
        ["image", "moss.jpg"],
        ["video", "texture.mp4"],
        ["image", "detail.jpg"],
      ]);
      expect(media[1]?.variantId).toBe(moss?.id);
      expect(media[0]?.variantId).toBeNull();
      expect(media[2]).toMatchObject({ widthPx: null, heightPx: null });
    });

    it("lists only published collections the product belongs to", async () => {
      const { body } = await getJson<ItemResponse<ProductDetail>>(
        `${api}/products/synthetic-colour-study`,
      );

      expect(body.data.collections).toEqual([
        { slug: "synthetic-monsoon-edit", name: "Synthetic Monsoon Edit (test fixture)" },
        { slug: "synthetic-studio-neutrals", name: "Synthetic Studio Neutrals (test fixture)" },
      ]);
    });

    it("returns a one-of-a-kind piece with exactly one variant", async () => {
      const { body } = await getJson<ItemResponse<ProductDetail>>(
        `${api}/products/synthetic-one-of-a-kind`,
      );

      expect(body.data.productType).toBe("one_of_a_kind");
      expect(body.data.variants).toHaveLength(1);
      expect(body.data.variants[0]).toMatchObject({
        sku: "SYN-OOAK-0001",
        price: { currency: "INR", amountPaise: 42_500_000 },
        availability: "in_stock",
      });
      expect(body.data.specifications.materials).toEqual([
        { slug: "wool", name: "Wool", percentage: null },
      ]);
    });

    it("derives availability per variant", async () => {
      const weave = await getJson<ItemResponse<ProductDetail>>(
        `${api}/products/synthetic-plain-weave`,
      );
      const soldOut = await getJson<ItemResponse<ProductDetail>>(
        `${api}/products/synthetic-sold-out`,
      );
      const paused = await getJson<ItemResponse<ProductDetail>>(
        `${api}/products/synthetic-paused-runner`,
      );

      expect(weave.body.data.variants.map((variant) => variant.availability)).toEqual([
        "in_stock",
        "out_of_stock",
        "in_stock",
      ]);
      // The third variant has stock but is paused, so it cannot lift the product to "in_stock".
      expect(soldOut.body.data.variants.map((variant) => variant.availability)).toEqual([
        "out_of_stock",
        "out_of_stock",
        "unavailable",
      ]);
      expect(soldOut.body.data.availability).toBe("out_of_stock");
      expect(paused.body.data.availability).toBe("unavailable");
      expect(paused.body.data.category?.slug).toBe("synthetic-runners");
    });

    it("exposes only the documented fields", async () => {
      const { body, text } = await getJson<ItemResponse<ProductDetail>>(
        `${api}/products/synthetic-colour-study`,
      );

      expect(Object.keys(body.data).sort()).toEqual([
        "availability",
        "category",
        "collections",
        "description",
        "id",
        "media",
        "name",
        "price",
        "productType",
        "slug",
        "specifications",
        "variants",
      ]);
      expect(text).not.toMatch(INTERNAL);
    });

    it("answers unknown, draft, archived and variant-less products with one identical 404", async () => {
      const bodies = [];
      for (const slug of ["synthetic-does-not-exist", ...HIDDEN_PRODUCT_SLUGS]) {
        const { status, body } = await getJson<ErrorBody>(`${api}/products/${slug}`);
        expect(status).toBe(404);
        bodies.push({ ...body.error, requestId: "" });
      }

      expect(new Set(bodies.map((body) => JSON.stringify(body))).size).toBe(1);
      expect(bodies[0]).toEqual({
        code: "NOT_FOUND",
        message: "Product not found.",
        requestId: "",
      });
    });

    it.each([
      ["Synthetic-Plain-Weave"],
      ["synthetic--plain"],
      ["synthetic_plain"],
      ["a".repeat(121)],
      ["%27%20OR%201%3D1--"],
    ])("rejects the malformed slug %s with 400", async (slug) => {
      const { status, body } = await getJson<ErrorBody>(`${api}/products/${slug}`);

      expect(status).toBe(400);
      expect(body.error.code).toBe("VALIDATION_ERROR");
      expect(body.error.details?.[0]?.path).toBe("slug");
    });

    it("rejects query parameters it does not support", async () => {
      const { status, body } = await getJson<ErrorBody>(
        `${api}/products/synthetic-plain-weave?include=drafts`,
      );

      expect(status).toBe(400);
      expect(body.error.code).toBe("VALIDATION_ERROR");
    });
  });

  describe("GET /collections", () => {
    it("lists published collections in display order", async () => {
      const { status, body } = await getJson<ListResponse<CollectionSummary>>(`${api}/collections`);

      expect(status).toBe(200);
      expect(body.data).toEqual([
        {
          id: expect.stringMatching(UUID) as string,
          slug: "synthetic-monsoon-edit",
          name: "Synthetic Monsoon Edit (test fixture)",
          description: "Synthetic test fixture. Not real merchandise.",
          coverImage: {
            assetKey: "synthetic/synthetic-plain-weave/front.jpg",
            alt: "Synthetic placeholder: plain weave, front view",
            widthPx: 2400,
            heightPx: 3000,
          },
        },
        {
          id: expect.stringMatching(UUID) as string,
          slug: "synthetic-studio-neutrals",
          name: "Synthetic Studio Neutrals (test fixture)",
          description: "Synthetic test fixture. Not real merchandise.",
          coverImage: {
            assetKey: "synthetic/synthetic-colour-study/front.jpg",
            alt: "Synthetic placeholder: colour study, front view",
            widthPx: 2400,
            heightPx: 3000,
          },
        },
      ]);
      expect(body.page).toEqual({ limit: 24, hasMore: false, nextCursor: null });
    });

    it("paginates with a bounded limit", async () => {
      const first = await getJson<ListResponse<CollectionSummary>>(`${api}/collections?limit=1`);
      const second = await getJson<ListResponse<CollectionSummary>>(
        `${api}/collections?limit=1&cursor=${first.body.page.nextCursor}`,
      );
      const tooMany = await getJson<ErrorBody>(`${api}/collections?limit=49`);

      expect(first.body.data.map((collection) => collection.slug)).toEqual([
        "synthetic-monsoon-edit",
      ]);
      expect(first.body.page.hasMore).toBe(true);
      expect(second.body.data.map((collection) => collection.slug)).toEqual([
        "synthetic-studio-neutrals",
      ]);
      expect(second.body.page).toEqual({ limit: 1, hasMore: false, nextCursor: null });
      expect(tooMany.status).toBe(400);
    });
  });

  describe("GET /collections/:slug", () => {
    it("returns the collection with its published products in collection order", async () => {
      const { status, body, text } = await getJson<CollectionDetailResponse>(
        `${api}/collections/synthetic-monsoon-edit`,
      );

      expect(status).toBe(200);
      expect(body.data).toMatchObject({
        slug: "synthetic-monsoon-edit",
        name: "Synthetic Monsoon Edit (test fixture)",
      });
      // The draft product linked at position 2 is absent.
      expect(body.data.products.map((product) => product.slug)).toEqual([
        "synthetic-plain-weave",
        "synthetic-colour-study",
        "synthetic-sold-out",
      ]);
      expect(body.page).toEqual({ limit: 24, hasMore: false, nextCursor: null });
      expect(text).not.toMatch(INTERNAL);
    });

    it("shows a product in every collection it belongs to", async () => {
      const neutrals = await getJson<CollectionDetailResponse>(
        `${api}/collections/synthetic-studio-neutrals`,
      );

      expect(neutrals.body.data.products.map((product) => product.slug)).toEqual([
        "synthetic-colour-study",
        "synthetic-one-of-a-kind",
      ]);
    });

    it("paginates its products without repeats or gaps", async () => {
      const slugs: string[] = [];
      let cursor: string | null = null;
      do {
        const query: string = cursor === null ? "" : `&cursor=${cursor}`;
        const { body } = await getJson<CollectionDetailResponse>(
          `${api}/collections/synthetic-monsoon-edit?limit=1${query}`,
        );
        expect(body.data.products.length).toBeLessThanOrEqual(1);
        slugs.push(...body.data.products.map((product) => product.slug));
        cursor = body.page.nextCursor;
      } while (cursor !== null);

      expect(slugs).toEqual([
        "synthetic-plain-weave",
        "synthetic-colour-study",
        "synthetic-sold-out",
      ]);
    });

    it("answers unknown and unpublished collections with one identical 404", async () => {
      const unknown = await getJson<ErrorBody>(`${api}/collections/synthetic-nothing-here`);
      const draft = await getJson<ErrorBody>(`${api}/collections/synthetic-unreleased-edit`);

      expect(unknown.status).toBe(404);
      expect(draft.status).toBe(404);
      expect({ ...draft.body.error, requestId: "" }).toEqual({
        ...unknown.body.error,
        requestId: "",
      });
      expect(unknown.body.error.message).toBe("Collection not found.");
    });

    it("rejects malformed slugs and unsupported parameters", async () => {
      const badSlug = await getJson<ErrorBody>(`${api}/collections/Bad_Slug`);
      const badQuery = await getJson<ErrorBody>(
        `${api}/collections/synthetic-monsoon-edit?material=wool`,
      );

      expect(badSlug.status).toBe(400);
      expect(badQuery.status).toBe(400);
      expect(badQuery.body.error.code).toBe("VALIDATION_ERROR");
    });
  });

  describe("read-only surface", () => {
    it.each(["POST", "PUT", "PATCH", "DELETE"])("has no %s routes", async (method) => {
      for (const path of ["/products", "/products/synthetic-plain-weave", "/collections"]) {
        const { status, body } = await getJson<ErrorBody>(`${api}${path}`, {
          method,
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name: "x" }),
        });
        expect(status).toBe(404);
        expect(body.error.code).toBe("NOT_FOUND");
      }
    });

    it("cannot write even if a query tried to: catalogue reads run in read-only transactions", async () => {
      const { sql } = await import("drizzle-orm");

      const attempt = db.database.orm.transaction(
        (tx) => tx.execute(sql`UPDATE products SET name = 'changed'`),
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );

      await expect(attempt).rejects.toMatchObject({ cause: { code: "25006" } });
    });

    it("still serves the health endpoints", async () => {
      const live = await getJson(`${api}/health/live`);
      const ready = await getJson(`${api}/health/ready`);

      expect(live.body).toEqual({ status: "ok" });
      expect(ready.body).toEqual({ status: "ready", checks: { database: "up" } });
    });
  });
});

describe("public catalogue API against a database that was never migrated", () => {
  it("returns a safe 500 and logs the failed statement without request input", async () => {
    const db = await openTestDatabase("unmigrated", { empty: true });
    const lines: string[] = [];
    const logger = pino(
      { level: "info" },
      new Writable({
        write(chunk: Buffer, _encoding, done) {
          lines.push(chunk.toString());
          done();
        },
      }),
    );
    const app = await serve(
      createApp({
        logger,
        database: db.database,
        databaseRequired: true,
        isShuttingDown: () => false,
        catalog: createCatalogService(createCatalogRepository(db.database.orm)),
      }),
    );

    try {
      const { status, body, text } = await getJson<ErrorBody>(
        `${app.baseUrl}/api/v1/products/private-looking-slug`,
      );

      expect(status).toBe(500);
      expect(body.error).toEqual({
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred.",
        requestId: expect.stringMatching(UUID) as string,
      });
      expect(text).not.toMatch(/select|relation|products|42P01|drizzle/i);

      // The request line records the URL path as usual; the failure entry must
      // carry the statement with placeholders, never the values bound to them.
      const failure = lines.find((line) => line.includes("Database query failed")) ?? "";
      expect(failure).toContain("42P01");
      expect(failure).toContain('\\"slug\\" = $1');
      expect(failure).not.toContain("private-looking-slug");
    } finally {
      await app.close();
      await db.close();
    }
  });
});
