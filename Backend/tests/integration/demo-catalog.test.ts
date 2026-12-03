import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  DEMO_PIECES,
  demoRows,
  imageKeys,
  planDemoCatalog,
  seedDemoCatalog,
  variantsOf,
  type DemoImage,
} from "../../scripts/demo-catalog.ts";
import { MIGRATIONS_FOLDER, runMigrations } from "../../src/db/migrations.ts";
import type {
  CollectionSummary,
  ItemResponse,
  ListResponse,
  ProductDetail,
} from "../../src/modules/catalog/catalog.types.ts";
import {
  createCatalogApp,
  getJson,
  openTestDatabase,
  serve,
  type RunningApp,
  type TestDatabase,
} from "../support/integration.ts";
import { PUBLIC_PRODUCT_SLUGS, seedSyntheticCatalog } from "../support/synthetic-catalog.ts";

/** Every picture the catalogue may use, whether or not this checkout has built it. */
const IMAGES = new Map<string, DemoImage>(
  DEMO_PIECES.flatMap((piece) =>
    piece.colours.flatMap((colour) =>
      imageKeys(piece.slug, colour.key).map((key) => [
        key,
        {
          key,
          alt: `Computer-generated demonstration image: ${key}`,
          width: 1440,
          height: 1800,
        },
      ]),
    ),
  ),
);
const VARIANTS = DEMO_PIECES.flatMap(variantsOf);

describe("demonstration catalogue in a database", () => {
  let db: TestDatabase;
  let app: RunningApp;

  beforeAll(async () => {
    db = await openTestDatabase("demo_catalog");
    app = await serve(createCatalogApp(db.database));
  });
  afterAll(async () => {
    await app.close();
    await db.close();
  });

  it("is refused while a picture is missing, leaving nothing behind", async () => {
    const some = new Map([...IMAGES].slice(5));
    await expect(seedDemoCatalog(db.database.orm, some)).rejects.toThrow(/are not built/);
    const { rows } = await db.admin.query("SELECT 1 FROM products");
    expect(rows).toHaveLength(0);
  });

  it("is inserted whole, and inserting it again changes nothing", async () => {
    const first = await seedDemoCatalog(db.database.orm, IMAGES);
    expect(first).toEqual({
      outcome: "seeded",
      products: 48,
      variants: VARIANTS.length,
      images: VARIANTS.length * 2,
    });
    expect(await seedDemoCatalog(db.database.orm, IMAGES)).toMatchObject({
      outcome: "already-present",
      products: 48,
    });
    const { rows } = await db.admin.query<{ n: number }>("SELECT count(*)::int AS n FROM products");
    expect(rows[0]?.n).toBe(48);
  });

  it("can be browsed: categories, collections with covers, search, filters and order", async () => {
    interface Search {
      data: { slug: string; price: { fromPaise: number } }[];
      meta: { total: number };
      facets: { categories: { label: string; count: number }[] };
    }
    const all = (await getJson<Search>(`${app.baseUrl}/api/v1/search`)).body;
    expect(all.meta.total).toBe(48);
    expect(all.facets.categories.map((category) => category.label)).toEqual([
      "Furniture",
      "Lighting",
      "Rugs and carpets",
      "Decor and objects",
      "Soft furnishings",
      "Art and accessories",
    ]);
    const lamps = (
      await getJson<Search>(`${app.baseUrl}/api/v1/search?category=demo-lighting&sort=price-asc`)
    ).body;
    expect(lamps.meta.total).toBe(8);
    const prices = lamps.data.map((hit) => hit.price.fromPaise);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
    expect((await getJson<Search>(`${app.baseUrl}/api/v1/search?q=sofa`)).body.data[0]?.slug).toBe(
      "demo-marl-sofa",
    );
    expect(
      (await getJson<Search>(`${app.baseUrl}/api/v1/search?availability=out_of_stock`)).body.meta
        .total,
    ).toBeGreaterThan(0);

    const collections = (
      await getJson<ListResponse<CollectionSummary>>(`${app.baseUrl}/api/v1/collections`)
    ).body.data;
    expect(collections).toHaveLength(4);
    expect(collections.map((collection) => collection.coverImage?.assetKey)).toEqual([
      "demo/pieces/ovale-lounge-chair-oat.jpg",
      "demo/pieces/handled-vessel-terracotta.jpg",
      "demo/pieces/arc-floor-lamp-brass-tone.jpg",
      "demo/pieces/plinth-coffee-table-travertine-tone.jpg",
    ]);
  });

  it("shows each colour its own pictures, and each stock situation as it is", async () => {
    const product = async (slug: string) =>
      (await getJson<ItemResponse<ProductDetail>>(`${app.baseUrl}/api/v1/products/${slug}`)).body
        .data;

    const chair = await product("demo-channel-armchair");
    expect(
      Object.fromEntries(
        chair.variants.map((variant) => [variant.color.name, variant.availability]),
      ),
    ).toEqual({ Terracotta: "in_stock", Ivory: "out_of_stock", Forest: "in_stock" });
    for (const variant of chair.variants) {
      const own = chair.media.filter((item) => item.variantId === variant.id);
      expect(own.map((item) => item.assetKey)).toEqual(
        imageKeys("demo-channel-armchair", variant.color.name.toLowerCase()),
      );
    }
    expect(chair.specifications).toMatchObject({ construction: null, materials: [] });

    const few = await product("demo-ovale-lounge-chair");
    expect(few.variants.map((variant) => variant.lowStock)).toEqual([false, true, false]);
    const bolster = await product("demo-bolster");
    expect(bolster.variants.map((variant) => variant.availability)).toEqual([
      "in_stock",
      "unavailable",
    ]);
    expect((await product("demo-disc-wall-light")).availability).toBe("out_of_stock");
    expect((await product("demo-balance-sculpture")).productType).toBe("one_of_a_kind");
  });
});

describe("beside another catalogue", () => {
  it("is refused: demonstration pieces are never mixed with anything else", async () => {
    const db = await openTestDatabase("demo_mixed");
    try {
      await seedSyntheticCatalog(db.database.orm);
      await expect(seedDemoCatalog(db.database.orm, IMAGES)).rejects.toThrow(
        /not demonstration pieces/,
      );
      const { rows } = await db.admin.query("SELECT 1 FROM products WHERE slug LIKE 'demo-%'");
      expect(rows).toHaveLength(0);
    } finally {
      await db.close();
    }
  });
});

/** Every value of every row the catalogue's tables held before the demonstration came. */
async function everythingElse(db: TestDatabase): Promise<Record<string, string[]>> {
  const product = "SELECT id FROM products WHERE slug NOT LIKE 'demo-%'";
  const variant = `SELECT id FROM product_variants WHERE product_id IN (${product})`;
  const tables: Record<string, string> = {
    products: "slug NOT LIKE 'demo-%'",
    collections: "slug NOT LIKE 'demo-%'",
    categories: "slug NOT LIKE 'demo-%'",
    materials: "true",
    product_variants: `product_id IN (${product})`,
    inventory_levels: `variant_id IN (${variant})`,
    product_media: `product_id IN (${product})`,
    product_materials: `product_id IN (${product})`,
    product_collections: `product_id IN (${product})`,
    product_search: `product_id IN (${product})`,
  };
  const entries = await Promise.all(
    Object.entries(tables).map(async ([table, where]) => {
      const { rows } = await db.admin.query<{ row: string }>(
        `SELECT t::text AS row FROM ${table} t WHERE ${where} ORDER BY 1`,
      );
      return [table, rows.map(({ row }) => row)] as const;
    }),
  );
  return Object.fromEntries(entries);
}

async function rowCount(db: TestDatabase, table: string): Promise<number> {
  const { rows } = await db.admin.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`);
  return rows[0]?.n ?? -1;
}

const BESIDE = { beside: "synthetic-" };

describe("beside the development fixtures, when asked to", () => {
  let db: TestDatabase;
  let app: RunningApp;
  let before: Record<string, string[]>;

  beforeAll(async () => {
    db = await openTestDatabase("demo_beside");
    await seedSyntheticCatalog(db.database.orm);
    before = await everythingElse(db);
    app = await serve(createCatalogApp(db.database));
  });
  afterAll(async () => {
    await app.close();
    await db.close();
  });

  it("can be looked at first, without writing anything", async () => {
    const plan = await planDemoCatalog(db.database.orm, IMAGES, BESIDE);
    expect(plan.present).toBe(false);
    expect(plan.others).toMatchObject({ products: 8, product_variants: 15, collections: 3 });
    expect(plan.adds).toMatchObject({
      products: 48,
      product_variants: 134,
      inventory_levels: 134,
      collections: 4,
      categories: 6,
    });
    expect(await rowCount(db, "products")).toBe(8);
  });

  it("adds the whole catalogue and changes no row that was there", async () => {
    const result = await seedDemoCatalog(db.database.orm, IMAGES, BESIDE);
    expect(result).toMatchObject({ outcome: "seeded", products: 48, variants: 134 });
    expect(await everythingElse(db)).toEqual(before);
    for (const [table, added] of Object.entries(demoRows(IMAGES))) {
      expect(await rowCount(db, table), table).toBe((before[table]?.length ?? 0) + added);
    }
  });

  it("duplicates nothing when run again, even twice at once", async () => {
    const again = await Promise.all([
      seedDemoCatalog(db.database.orm, IMAGES, BESIDE),
      seedDemoCatalog(db.database.orm, IMAGES, BESIDE),
    ]);
    expect(again.map((result) => result.outcome)).toEqual(["already-present", "already-present"]);
    expect(await planDemoCatalog(db.database.orm, IMAGES, BESIDE)).toMatchObject({
      present: true,
      adds: { products: 0, product_variants: 0 },
    });
    expect(await rowCount(db, "products")).toBe(56);
    expect(await everythingElse(db)).toEqual(before);
  });

  it("opens the shop with the new pieces; the fixtures follow", async () => {
    interface Search {
      data: { slug: string }[];
      page: { nextCursor: string | null };
      meta: { total: number };
      facets: { categories: { value: string }[] };
    }
    const slugs: string[] = [];
    let cursor: string | null = null;
    do {
      const { body }: { body: Search } = await getJson<Search>(
        `${app.baseUrl}/api/v1/search?limit=24${cursor === null ? "" : `&cursor=${cursor}`}`,
      );
      slugs.push(...body.data.map((hit) => hit.slug));
      cursor = body.page.nextCursor;
    } while (cursor !== null);
    expect(slugs).toHaveLength(53);
    expect(new Set(slugs).size).toBe(53);
    expect(slugs.slice(0, 48).every((slug) => slug.startsWith("demo-"))).toBe(true);
    expect(slugs.slice(48)).toEqual([...PUBLIC_PRODUCT_SLUGS]);

    const { facets } = (await getJson<Search>(`${app.baseUrl}/api/v1/search`)).body;
    expect(facets.categories.map((category) => category.value)).toEqual([
      "demo-art-and-accessories",
      "demo-decor-and-objects",
      "demo-furniture",
      "demo-lighting",
      "demo-rugs-and-carpets",
      "demo-soft-furnishings",
      "synthetic-rugs",
      "synthetic-runners",
    ]);
    const collections = (
      await getJson<ListResponse<CollectionSummary>>(`${app.baseUrl}/api/v1/collections`)
    ).body.data.map((collection) => collection.slug);
    expect(collections).toEqual([
      "synthetic-monsoon-edit",
      "demo-the-quiet-room",
      "demo-earth-and-ember",
      "demo-after-dark",
      "demo-soft-geometry",
      "synthetic-studio-neutrals",
    ]);
  });
});

describe("beside the development fixtures, refused", () => {
  async function withFixtures(label: string, work: (db: TestDatabase) => Promise<void>) {
    const db = await openTestDatabase(label);
    try {
      await seedSyntheticCatalog(db.database.orm);
      await work(db);
    } finally {
      await db.close();
    }
  }

  it("where any other product exists", async () => {
    await withFixtures("demo_real", async (db) => {
      await db.admin.query(
        "INSERT INTO products (slug, name, description, product_type, status) VALUES ('a-real-rug', 'A real rug', 'Not a fixture.', 'standard', 'draft')",
      );
      await expect(seedDemoCatalog(db.database.orm, IMAGES, BESIDE)).rejects.toThrow(
        /1 products that are not demonstration pieces or test fixtures/,
      );
      await expect(planDemoCatalog(db.database.orm, IMAGES, BESIDE)).rejects.toThrow(/Not seeded/);
      expect(await rowCount(db, "products")).toBe(9);
    });
  });

  it("where only part of it exists", async () => {
    await withFixtures("demo_part", async (db) => {
      await db.admin.query(
        "INSERT INTO products (slug, name, description, product_type, status) VALUES ('demo-marl-sofa', 'Marl Sofa', 'Alone.', 'standard', 'draft')",
      );
      await expect(seedDemoCatalog(db.database.orm, IMAGES, BESIDE)).rejects.toThrow(
        /1 demonstration pieces are there but 47 are not/,
      );
      expect(await rowCount(db, "products")).toBe(9);
    });
  });

  it("whole, when anything fails part of the way through", async () => {
    await withFixtures("demo_fail", async (db) => {
      const before = await everythingElse(db);
      // Passes every earlier step, then refuses the last piece.
      await db.admin.query(`
        CREATE FUNCTION refuse_last() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN
            IF (SELECT count(*) FROM products WHERE slug LIKE 'demo-%') >= 47 THEN
              RAISE EXCEPTION 'stopped on purpose';
            END IF;
            RETURN NEW;
          END $$;
        CREATE TRIGGER refuse_last BEFORE INSERT ON products FOR EACH ROW EXECUTE FUNCTION refuse_last();`);
      await expect(seedDemoCatalog(db.database.orm, IMAGES, BESIDE)).rejects.toThrow();
      expect(await rowCount(db, "products")).toBe(8);
      expect(await rowCount(db, "categories")).toBe(2);
      expect(await rowCount(db, "collections")).toBe(3);
      expect(await everythingElse(db)).toEqual(before);
    });
  });

  it("whole, when a row that was there would change", async () => {
    await withFixtures("demo_touch", async (db) => {
      const before = await everythingElse(db);
      // Something in the database that meddles with an existing row as pieces arrive.
      await db.admin.query(`
        CREATE FUNCTION meddle() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN
            UPDATE collections SET position = position + 1 WHERE slug = 'synthetic-monsoon-edit';
            RETURN NULL;
          END $$;
        CREATE TRIGGER meddle AFTER INSERT ON products FOR EACH ROW EXECUTE FUNCTION meddle();`);
      await expect(seedDemoCatalog(db.database.orm, IMAGES, BESIDE)).rejects.toThrow(
        "Rolled back: rows already in collections would have changed.",
      );
      expect(await rowCount(db, "products")).toBe(8);
      expect(await everythingElse(db)).toEqual(before);
    });
  });
});

describe("which migrations it needs", () => {
  it("only those up to 0004: the later ones add nothing to the catalogue, and can follow", async () => {
    const folder = mkdtempSync(path.join(tmpdir(), "carpet-migrations-"));
    const db = await openTestDatabase("demo_0004", { empty: true });
    try {
      cpSync(MIGRATIONS_FOLDER, folder, { recursive: true });
      const journal = path.join(folder, "meta/_journal.json");
      const all = JSON.parse(readFileSync(journal, "utf8")) as { entries: { tag: string }[] };
      writeFileSync(journal, JSON.stringify({ ...all, entries: all.entries.slice(0, 5) }));
      expect((await runMigrations(db.url, folder)).pending.at(-1)?.tag).toBe(
        "0004_product_search_maintenance",
      );

      await seedSyntheticCatalog(db.database.orm);
      const before = await everythingElse(db);
      await seedDemoCatalog(db.database.orm, IMAGES, BESIDE);
      const app = await serve(createCatalogApp(db.database));
      try {
        const total = async () =>
          (await getJson<{ meta: { total: number } }>(`${app.baseUrl}/api/v1/search`)).body.meta
            .total;
        expect(await total()).toBe(53);
        const sofa = await getJson(`${app.baseUrl}/api/v1/products/demo-marl-sofa`);
        expect(sofa.status).toBe(200);

        // The rest, afterwards: nothing in the catalogue moves.
        const catalogue = () =>
          Promise.all(
            ["products", "product_variants", "inventory_levels", "product_media"].map(
              async (table) =>
                (
                  await db.admin.query<{ row: string }>(
                    `SELECT t::text AS row FROM ${table} t ORDER BY 1`,
                  )
                ).rows,
            ),
          );
        const atFour = await catalogue();
        expect((await runMigrations(db.url)).pending).toHaveLength(all.entries.length - 5);
        expect(await catalogue()).toEqual(atFour);
        expect(await everythingElse(db)).toEqual(before);
        expect(await total()).toBe(53);
      } finally {
        await app.close();
      }
    } finally {
      await db.close();
      rmSync(folder, { recursive: true, force: true });
    }
  });
});
