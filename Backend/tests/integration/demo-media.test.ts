import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { assertDemoTarget, importDemoMedia, readDemoPlacements } from "../../scripts/demo-media.ts";
import type {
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
import { seedSyntheticCatalog } from "../support/synthetic-catalog.ts";

/** Everything the import must never change, as one comparable value. */
async function protectedRows(db: TestDatabase): Promise<string> {
  const tables = [
    "products",
    "product_variants",
    "inventory_levels",
    "collections",
    "product_collections",
    "product_materials",
  ];
  const snapshot: Record<string, unknown> = {};
  for (const table of tables) {
    snapshot[table] = (await db.admin.query(`SELECT * FROM ${table} ORDER BY 1, 2`)).rows;
  }
  return JSON.stringify(snapshot);
}

describe("demonstration media import", () => {
  const placements = readDemoPlacements();
  let db: TestDatabase;
  let app: RunningApp;
  let before: string;

  beforeAll(async () => {
    db = await openTestDatabase("demo_media");
    await seedSyntheticCatalog(db.database.orm);
    before = await protectedRows(db);
    app = await serve(createCatalogApp(db.database));
  });

  afterAll(async () => {
    await app.close();
    await db.close();
  });

  it("attaches every demonstration image and moves the fixtures' missing-file records behind them", async () => {
    const result = await importDemoMedia(db.database.orm, placements);

    expect(result).toEqual({
      // Six demonstration placements; the seventh manifest image is the homepage hero.
      inserted: 6,
      updated: 0,
      unchanged: 0,
      // plain weave 1, colour study 5, one of a kind 2; the runner and sold-out fixtures had none.
      placeholdersMoved: 8,
      missingProducts: [],
    });
  });

  it("changes nothing on a second run", async () => {
    const result = await importDemoMedia(db.database.orm, placements);

    expect(result).toEqual({
      inserted: 0,
      updated: 0,
      unchanged: 6,
      placeholdersMoved: 0,
      missingProducts: [],
    });
    const count = await db.admin.query(
      "SELECT count(*)::int AS n FROM product_media WHERE storage_key LIKE 'demo/%'",
    );
    expect(count.rows[0]).toEqual({ n: 6 });
  });

  it("leaves products, variants, prices, inventory and collections untouched", async () => {
    expect(await protectedRows(db)).toBe(before);
  });

  it("makes the demonstration image each product's first image in the API", async () => {
    const { body } = await getJson<ListResponse<ProductSummary>>(`${app.baseUrl}/api/v1/products`);
    const primary = Object.fromEntries(
      body.data.map((product) => [product.slug, product.primaryImage?.assetKey]),
    );

    expect(primary).toEqual({
      "synthetic-sold-out": "demo/yarn-cones-and-notes.jpg",
      "synthetic-paused-runner": "demo/woven-jute.jpg",
      "synthetic-one-of-a-kind": "demo/hand-knotting-on-loom.jpg",
      "synthetic-colour-study": "demo/cut-pile-texture.jpg",
      "synthetic-plain-weave": "demo/raw-wool-fleece.jpg",
    });
  });

  it("orders a gallery deterministically: demonstration images first, then the fixture records", async () => {
    const { body } = await getJson<ItemResponse<ProductDetail>>(
      `${app.baseUrl}/api/v1/products/synthetic-one-of-a-kind`,
    );

    expect(body.data.media.map((item) => item.assetKey)).toEqual([
      "demo/hand-knotting-on-loom.jpg",
      "demo/knotted-band-on-loom.jpg",
      "synthetic/synthetic-one-of-a-kind/front.jpg",
      "synthetic/synthetic-one-of-a-kind/detail.jpg",
    ]);
    expect(body.data.media[0]).toMatchObject({ widthPx: 2400, heightPx: 3000, variantId: null });
    expect(body.data.media[0]?.alt).toMatch(/^Demonstration image, not this product:/);
  });

  it("never attaches a demonstration image to a variant", async () => {
    const rows = await db.admin.query(
      "SELECT 1 FROM product_media WHERE storage_key LIKE 'demo/%' AND variant_id IS NOT NULL",
    );

    expect(rows.rowCount).toBe(0);
  });

  it("refuses non-synthetic products and non-demonstration images, changing nothing", async () => {
    const [first] = placements;
    if (first === undefined) throw new Error("no placements in the manifest");
    const mediaBefore = (await db.admin.query("SELECT * FROM product_media ORDER BY id")).rows;

    await expect(
      importDemoMedia(db.database.orm, [{ ...first, slug: "a-real-product" }]),
    ).rejects.toThrow(/only synthetic test products/);
    await expect(
      importDemoMedia(db.database.orm, [
        { ...first, asset: { ...first.asset, category: "product", key: "products/real.jpg" } },
      ]),
    ).rejects.toThrow(/only "demo" images/);
    await expect(importDemoMedia(db.database.orm, [{ ...first, position: 10 }])).rejects.toThrow(
      /position must be/,
    );

    expect((await db.admin.query("SELECT * FROM product_media ORDER BY id")).rows).toEqual(
      mediaBefore,
    );
  });

  it("reports products that are not present instead of creating them", async () => {
    const [first] = placements;
    if (first === undefined) throw new Error("no placements in the manifest");

    const result = await importDemoMedia(db.database.orm, [
      { ...first, slug: "synthetic-not-seeded" },
    ]);

    expect(result.missingProducts).toEqual(["synthetic-not-seeded"]);
    expect(result.inserted).toBe(0);
  });
});

describe("demonstration media import target guard", () => {
  const url = (database: string, host = "127.0.0.1") => `postgresql://u:p@${host}:5433/${database}`;

  it("accepts the local development database with --confirm", () => {
    expect(assertDemoTarget(url("carpet_commerce_dev"), {}, ["--confirm"])).toBe(
      "carpet_commerce_dev",
    );
  });

  it("refuses production, other databases, remote hosts and a missing --confirm", () => {
    expect(() =>
      assertDemoTarget(url("carpet_commerce_dev"), { NODE_ENV: "production" }, ["--confirm"]),
    ).toThrow(/production/);
    expect(() => assertDemoTarget(url("carpet_commerce_prod"), {}, ["--confirm"])).toThrow(
      /only the local/,
    );
    expect(() =>
      assertDemoTarget(url("carpet_commerce_dev", "db.example.internal"), {}, ["--confirm"]),
    ).toThrow(/only the local/);
    expect(() => assertDemoTarget(url("carpet_commerce_dev"), {}, [])).toThrow(/--confirm/);
  });
});
