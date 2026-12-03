import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { encodeCursor } from "../../src/modules/catalog/catalog.schemas.ts";
import type {
  CollectionDetailResponse,
  ListResponse,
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
import { seedLargeCatalog } from "../support/large-catalog.ts";

const PRODUCT_COUNT = 10_000;
const POOL_MAX = 5;

/** Tables large enough that reading them whole would be a defect. */
const LARGE_TABLES = ["products", "product_variants", "product_media", "product_collections"];

const VISIBLE = `products.status = 'published' AND EXISTS (
  SELECT 1 FROM product_variants v WHERE v.product_id = products.id AND v.status = 'published')`;

interface Statement {
  sql: string;
  params: unknown[];
}

interface PlanNode {
  "Node Type": string;
  "Relation Name"?: string;
  "Index Name"?: string;
  "Actual Rows": number;
  "Actual Loops": number;
  Plans?: PlanNode[];
}

function flatten(node: PlanNode): PlanNode[] {
  return [node, ...(node.Plans ?? []).flatMap(flatten)];
}

/** Fails the test if the planner did not use the expected index. */
function required(node: PlanNode | undefined): PlanNode {
  if (node === undefined) throw new Error("The expected index scan is missing from the plan");
  return node;
}

/** Total rows a node produced across all its executions. */
const rowsRead = (node: PlanNode): number => node["Actual Rows"] * node["Actual Loops"];

describe(`catalogue queries against ${PRODUCT_COUNT} synthetic products`, () => {
  let db: TestDatabase;
  let app: RunningApp;
  let api: string;
  let visibleCount: number;
  const log: Statement[] = [];

  /** Runs one request and returns the SQL statements it issued. */
  async function statementsFor(path: string): Promise<Statement[]> {
    log.length = 0;
    const { status } = await getJson(`${api}${path}`);
    expect(status).toBe(200);
    return [...log];
  }

  const selects = (statements: Statement[]): Statement[] =>
    statements.filter((statement) => /^select/i.test(statement.sql));

  /** Executes a captured statement under EXPLAIN ANALYZE with its real parameters. */
  async function plan(statement: Statement): Promise<PlanNode[]> {
    const { rows } = await db.admin.query<{ "QUERY PLAN": [{ Plan: PlanNode }] }>(
      `EXPLAIN (ANALYZE, FORMAT JSON) ${statement.sql}`,
      statement.params,
    );
    const root = rows[0]?.["QUERY PLAN"][0].Plan;
    if (root === undefined) throw new Error("EXPLAIN returned no plan");
    return flatten(root);
  }

  async function expectNoLargeTableScan(statements: Statement[]): Promise<void> {
    for (const statement of selects(statements)) {
      const scans = (await plan(statement)).filter(
        (node) =>
          node["Node Type"] === "Seq Scan" && LARGE_TABLES.includes(node["Relation Name"] ?? ""),
      );
      expect(scans, statement.sql).toEqual([]);
    }
  }

  beforeAll(async () => {
    db = await openTestDatabase("perf", {
      poolMax: POOL_MAX,
      onQuery: (sql, params) => log.push({ sql, params }),
    });
    const client = await db.admin.connect();
    try {
      await seedLargeCatalog(client, PRODUCT_COUNT);
    } finally {
      client.release();
    }
    const visible = await db.admin.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM products WHERE ${VISIBLE}`,
    );
    visibleCount = visible.rows[0]?.count ?? 0;

    app = await serve(createCatalogApp(db.database));
    api = `${app.baseUrl}/api/v1`;
  });

  afterAll(async () => {
    await app.close();
    await db.close();
  });

  it("is running against a catalogue of the intended size", async () => {
    const { rows } = await db.admin.query<Record<string, number>>(`
      SELECT (SELECT count(*)::int FROM products) AS products,
             (SELECT count(*)::int FROM product_variants) AS variants,
             (SELECT count(*)::int FROM product_media) AS media`);

    expect(rows[0]?.products).toBe(PRODUCT_COUNT);
    expect(rows[0]?.variants).toBeGreaterThan(30_000);
    expect(rows[0]?.media).toBe(30_000);
    expect(visibleCount).toBeGreaterThan(8_000);
    expect(visibleCount).toBeLessThan(PRODUCT_COUNT);
  });

  describe("query count per request", () => {
    it("lists products with four SELECTs in one transaction, whatever the page size", async () => {
      const counts = [];
      for (const limit of [1, 24, 48]) {
        const statements = await statementsFor(`/products?limit=${limit}`);
        expect(statements[0]?.sql).toBe("begin isolation level repeatable read read only");
        expect(statements.at(-1)?.sql).toBe("commit");
        counts.push(selects(statements).length);
      }

      expect(counts).toEqual([4, 4, 4]);
    });

    it("reads a product with five SELECTs, whatever its number of variants and media", async () => {
      const statements = await statementsFor("/products/synthetic-rug-00001");

      expect(selects(statements)).toHaveLength(5);
      expect(statements).toHaveLength(7);
    });

    it("reads a collection page with six SELECTs and the collection list with two", async () => {
      const collection = await statementsFor("/collections/synthetic-collection-03?limit=48");
      const list = await statementsFor("/collections");

      // One of each is the covers: a single query, however many collections are listed.
      expect(selects(collection)).toHaveLength(6);
      expect(selects(list)).toHaveLength(2);
    });
  });

  describe("query plans", () => {
    it("serves the first page from the listing index, without sorting or scanning", async () => {
      const statements = await statementsFor("/products?limit=24");
      const [pageQuery] = selects(statements);
      if (pageQuery === undefined) throw new Error("no page query captured");
      const nodes = await plan(pageQuery);

      const indexScan = nodes.find(
        (node) => node["Index Name"] === "products_published_listing_idx",
      );
      expect(nodes.filter((node) => node["Node Type"] === "Sort")).toEqual([]);
      // Reads about one page of index entries, not the catalogue.
      expect(rowsRead(required(indexScan))).toBeLessThanOrEqual(2 * 25);
      await expectNoLargeTableScan(statements);
    });

    it("serves a page deep in the catalogue just as cheaply", async () => {
      const { rows } = await db.admin.query<{ ms: string; id: string }>(
        `SELECT (extract(epoch from published_at) * 1000)::bigint AS ms, id
         FROM products WHERE ${VISIBLE}
         ORDER BY published_at DESC, id DESC OFFSET 8000 LIMIT 1`,
      );
      const anchor = rows[0];
      if (anchor === undefined) throw new Error("catalogue too small for a deep page");
      const cursor = encodeCursor({ k: "p", t: Number(anchor.ms), id: anchor.id });

      const statements = await statementsFor(`/products?limit=48&cursor=${cursor}`);
      const [pageQuery] = selects(statements);
      if (pageQuery === undefined) throw new Error("no page query captured");
      const nodes = await plan(pageQuery);
      const indexScan = nodes.find(
        (node) => node["Index Name"] === "products_published_listing_idx",
      );

      expect(nodes.filter((node) => node["Node Type"] === "Sort")).toEqual([]);
      expect(rowsRead(required(indexScan))).toBeLessThanOrEqual(2 * 49);
      await expectNoLargeTableScan(statements);
    });

    it("serves a collection page from the collection ordering index", async () => {
      const statements = await statementsFor("/collections/synthetic-collection-03?limit=48");
      const pageQuery = selects(statements)[1];
      if (pageQuery === undefined) throw new Error("no page query captured");
      const nodes = await plan(pageQuery);

      const indexScan = nodes.find(
        (node) => node["Index Name"] === "product_collections_collection_order_idx",
      );
      expect(nodes.filter((node) => node["Node Type"] === "Sort")).toEqual([]);
      expect(rowsRead(required(indexScan))).toBeLessThanOrEqual(2 * 49);
      await expectNoLargeTableScan(statements);
    });

    it("looks a product up by slug through the unique index", async () => {
      const statements = await statementsFor("/products/synthetic-rug-07777");
      const [lookup] = selects(statements);
      if (lookup === undefined) throw new Error("no lookup captured");

      expect(
        (await plan(lookup)).some((node) => node["Index Name"] === "products_slug_unique"),
      ).toBe(true);
      await expectNoLargeTableScan(statements);
    });
  });

  describe("pagination at scale", () => {
    it("walks the whole catalogue: every public product once, newest first", async () => {
      const slugs: string[] = [];
      let cursor: string | null = null;
      do {
        const query: string = cursor === null ? "" : `&cursor=${cursor}`;
        const { body } = await getJson<ListResponse<ProductSummary>>(
          `${api}/products?limit=48${query}`,
        );
        expect(body.data.length).toBeLessThanOrEqual(48);
        slugs.push(...body.data.map((product) => product.slug));
        cursor = body.page.nextCursor;
      } while (cursor !== null);

      expect(slugs).toHaveLength(visibleCount);
      expect(new Set(slugs).size).toBe(visibleCount);
      // Fixtures are published one minute apart in slug order, so newest-first is slug-descending.
      expect(slugs).toEqual([...slugs].sort().reverse());
    });

    it("walks a whole collection without repeats or gaps", async () => {
      const expected = await db.admin.query<{ count: number }>(
        `SELECT count(*)::int AS count
         FROM product_collections pc
         JOIN collections c ON c.id = pc.collection_id
         JOIN products ON products.id = pc.product_id
         WHERE c.slug = 'synthetic-collection-03' AND ${VISIBLE}`,
      );
      const slugs: string[] = [];
      let cursor: string | null = null;
      do {
        const query: string = cursor === null ? "" : `&cursor=${cursor}`;
        const { body } = await getJson<CollectionDetailResponse>(
          `${api}/collections/synthetic-collection-03?limit=48${query}`,
        );
        slugs.push(...body.data.products.map((product) => product.slug));
        cursor = body.page.nextCursor;
      } while (cursor !== null);

      expect(slugs.length).toBeGreaterThan(500);
      expect(slugs).toHaveLength(expected.rows[0]?.count ?? -1);
      expect(new Set(slugs).size).toBe(slugs.length);
      expect(slugs).toEqual([...slugs].sort());
    });

    it("keeps the largest page small on the wire", async () => {
      const { body, text } = await getJson<ListResponse<ProductSummary>>(
        `${api}/products?limit=48`,
      );

      expect(body.data).toHaveLength(48);
      expect(Buffer.byteLength(text)).toBeLessThan(64 * 1024);
    });
  });

  describe("connection pool", () => {
    it("serves a burst far larger than the pool without exceeding or leaking connections", async () => {
      const paths = [
        "/products?limit=48",
        "/products/synthetic-rug-00042",
        "/collections",
        "/collections/synthetic-collection-07?limit=24",
      ];
      let peak = 0;
      const sampler = setInterval(() => {
        peak = Math.max(peak, db.database.poolStats().total);
      }, 1);

      const responses = await Promise.all(
        Array.from({ length: 120 }, (_, index) => fetch(`${api}${paths[index % paths.length]}`)),
      );
      await Promise.all(responses.map((response) => response.arrayBuffer()));
      clearInterval(sampler);

      expect(
        responses.map((response) => response.status).filter((status) => status !== 200),
      ).toEqual([]);
      expect(peak).toBeGreaterThan(0);
      expect(peak).toBeLessThanOrEqual(POOL_MAX);
      const settled = db.database.poolStats();
      expect(settled.waiting).toBe(0);
      expect(settled.idle).toBe(settled.total);
    });
  });
});
