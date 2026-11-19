import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { SearchResponse } from "../../src/modules/search/search.types.ts";
import {
  createCatalogApp,
  getJson,
  openTestDatabase,
  serve,
  type RunningApp,
  type TestDatabase,
} from "../support/integration.ts";
import { seedSearchCatalog } from "../support/search-catalog.ts";

const PRODUCT_COUNT = 10_000;
const POOL_MAX = 5;
/** Development target for p95 read latency, on this machine, over loopback. Not a production claim. */
const P95_BUDGET_MS = 300;

interface Statement {
  sql: string;
  params: unknown[];
}

interface PlanNode {
  "Node Type": string;
  "Relation Name"?: string;
  "Index Name"?: string;
  Plans?: PlanNode[];
}

const flatten = (node: PlanNode): PlanNode[] => [node, ...(node.Plans ?? []).flatMap(flatten)];

/** Requests a shopper's session would make: browsing, sorting, searching, filtering, typing. */
const MIX: Record<string, string[]> = {
  browse: ["/search", "/search?sort=price-asc", "/search?sort=price-desc", "/search?sort=name-asc"],
  text: [
    "/search?q=saffron",
    "/search?q=saffron%20lattice",
    "/search?q=wool%20ivory",
    "/search?q=hand%20knotted%20runner",
    "/search?q=round&sort=price-asc",
    "/search?q=SRCH-00412",
  ],
  filters: [
    "/search?material=wool",
    "/search?material=wool&material=silk&color=ivory",
    "/search?size=160x230&color=grey&availability=in_stock",
    "/search?min_price=50000&max_price=150000&shape=runner",
    "/search?category=synthetic-rugs&construction=hand_knotted&sort=price-asc",
    "/search?collection=synthetic-edit-04&sort=name-asc",
    "/search?q=lattice&size=200x300&color=ivory&material=wool&sort=price-desc",
    "/search?color=blue&availability=in_stock&min_price=80000",
  ],
  suggestions: [
    "/search/suggestions?q=sa",
    "/search/suggestions?q=saf",
    "/search/suggestions?q=saffr",
    "/search/suggestions?q=lat",
    "/search/suggestions?q=wo",
    "/search/suggestions?q=hand%20kn",
  ],
};

const percentile = (sorted: number[], p: number): number =>
  sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] ?? NaN;

describe(`search against ${PRODUCT_COUNT} varied synthetic products`, () => {
  let db: TestDatabase;
  let app: RunningApp;
  let api: string;
  const log: Statement[] = [];

  async function statementsFor(path: string): Promise<Statement[]> {
    log.length = 0;
    const { status, text } = await getJson(`${api}${path}`);
    expect(status, text).toBe(200);
    return log.filter((statement) => /^\s*(with|select)/i.test(statement.sql));
  }

  async function analyze(statement: Statement): Promise<{ nodes: PlanNode[]; ms: number }> {
    const { rows } = await db.admin.query<{
      "QUERY PLAN": [{ Plan: PlanNode; "Execution Time": number }];
    }>(`EXPLAIN (ANALYZE, FORMAT JSON) ${statement.sql}`, statement.params);
    const result = rows[0]?.["QUERY PLAN"][0];
    if (result === undefined) throw new Error("EXPLAIN returned no plan");
    return { nodes: flatten(result.Plan), ms: result["Execution Time"] };
  }

  beforeAll(async () => {
    db = await openTestDatabase("searchperf", {
      poolMax: POOL_MAX,
      onQuery: (sql, params) => log.push({ sql, params }),
    });
    const client = await db.admin.connect();
    const started = performance.now();
    try {
      await seedSearchCatalog(client, PRODUCT_COUNT);
    } finally {
      client.release();
    }
    console.info(
      `[search perf] seeded in ${Math.round(performance.now() - started)} ms, documents maintained by triggers`,
    );
    app = await serve(createCatalogApp(db.database));
    api = `${app.baseUrl}/api/v1`;
  }, 300_000);

  afterAll(async () => {
    await app.close();
    await db.close();
  });

  it("is running against a catalogue of the intended size, with a document per product", async () => {
    const { rows } = await db.admin.query<Record<string, number>>(`
      SELECT (SELECT count(*)::int FROM products) AS products,
             (SELECT count(*)::int FROM product_variants) AS variants,
             (SELECT count(*)::int FROM product_search) AS documents`);
    const counts = rows[0] ?? {};

    expect(counts.products).toBe(PRODUCT_COUNT);
    expect(counts.variants).toBeGreaterThanOrEqual(30_000);
    expect(counts.documents).toBe(PRODUCT_COUNT);
  });

  describe("query plans", () => {
    it("finds text through the GIN index, in two statements plus the summary batch", async () => {
      const statements = await statementsFor("/search?q=saffron%20lattice");
      const [page, ...rest] = statements;
      if (page === undefined) throw new Error("no statement captured");
      const { nodes } = await analyze(page);

      expect(nodes.some((node) => node["Index Name"] === "product_search_document_idx")).toBe(true);
      expect(
        nodes.filter((node) => node["Node Type"] === "Seq Scan").map((n) => n["Relation Name"]),
      ).not.toContain("product_variants");
      // Page, three summary queries (variants, images, materials), facets.
      expect(rest).toHaveLength(4);
    });

    it("serves the first page of browsing from the listing index, reading little", async () => {
      const [page] = await statementsFor("/search");
      if (page === undefined) throw new Error("no statement captured");
      const { nodes, ms } = await analyze(page);

      expect(nodes.some((node) => node["Index Name"] === "products_published_listing_idx")).toBe(
        true,
      );
      expect(nodes.filter((node) => node["Node Type"] === "Seq Scan")).toEqual([]);
      console.info(`[search perf] browse page statement: ${ms.toFixed(1)} ms`);
    });

    it("computes every facet count in one statement", async () => {
      const statements = await statementsFor("/search");
      const facets = statements.at(-1);
      if (facets === undefined) throw new Error("no statement captured");
      const { ms } = await analyze(facets);

      expect(facets.sql).toMatch(/UNION ALL/);
      console.info(`[search perf] facet statement, whole catalogue: ${ms.toFixed(1)} ms`);
    });
  });

  describe("correctness at scale", () => {
    it("applies the variant rule: every hit has one variant meeting size, colour and stock", async () => {
      const body = (
        await getJson<SearchResponse>(
          `${api}/search?size=160x230&color=grey&availability=in_stock&limit=48`,
        )
      ).body;
      const { rows } = await db.admin.query<{ count: number }>(`
        SELECT count(*)::int AS count FROM products p
        WHERE p.status = 'published' AND EXISTS (
          SELECT 1 FROM product_variants v LEFT JOIN inventory_levels i ON i.variant_id = v.id
          WHERE v.product_id = p.id AND v.status = 'published' AND v.sales_status = 'active'
            AND v.width_mm = 1600 AND v.length_mm = 2300 AND v.color_family = 'grey'
            AND coalesce(i.on_hand - i.reserved, 0) > 0)`);

      expect(body.meta.total).toBe(rows[0]?.count);
      expect(body.meta.total).toBeGreaterThan(0);
      for (const hit of body.data) {
        const check = await db.admin.query(
          `SELECT 1 FROM product_variants v JOIN inventory_levels i ON i.variant_id = v.id
           WHERE v.sku = $1 AND v.width_mm = 1600 AND v.length_mm = 2300 AND v.color_family = 'grey'
             AND v.status = 'published' AND v.sales_status = 'active' AND i.on_hand - i.reserved > 0`,
          [hit.match.sku],
        );
        expect(check.rowCount, hit.slug).toBe(1);
      }
    });

    it.each([
      "?material=wool&sort=price-asc",
      "?color=ivory&sort=price-desc",
      "?q=lattice",
      "?category=synthetic-runners&sort=name-asc",
    ])("walks %s to the end: every match once, no gaps, despite tied prices", async (query) => {
      const first = (await getJson<SearchResponse>(`${api}/search${query}&limit=48`)).body;
      const seen = new Set(first.data.map((hit) => hit.id));
      let count = first.data.length;
      let cursor = first.page.nextCursor;
      while (cursor !== null) {
        const next = (
          await getJson<SearchResponse>(`${api}/search${query}&limit=48&cursor=${cursor}`)
        ).body;
        for (const hit of next.data) seen.add(hit.id);
        count += next.data.length;
        cursor = next.page.nextCursor;
      }

      expect(count).toBe(first.meta.total);
      expect(seen.size).toBe(count);
    });
  });

  it(`keeps p95 latency under ${P95_BUDGET_MS} ms for a mixed load, 8 requests at a time`, async () => {
    const queue = Object.entries(MIX).flatMap(([kind, paths]) =>
      Array.from({ length: 6 }, () => paths.map((path) => ({ kind, path }))).flat(),
    );
    const timings: Record<string, number[]> = {};
    let next = 0;
    const worker = async (): Promise<void> => {
      while (next < queue.length) {
        const item = queue[next++];
        if (item === undefined) return;
        const started = performance.now();
        const response = await fetch(`${api}${item.path}`);
        await response.arrayBuffer();
        const ms = performance.now() - started;
        expect(response.status, item.path).toBe(200);
        (timings[item.kind] ??= []).push(ms);
      }
    };
    await Promise.all(Array.from({ length: 8 }, worker));

    const all = Object.values(timings)
      .flat()
      .sort((a, b) => a - b);
    const report = Object.fromEntries(
      [...Object.entries(timings), ["all", all] as const].map(([kind, values]) => {
        const sorted = [...values].sort((a, b) => a - b);
        return [
          kind,
          {
            n: sorted.length,
            p50: Math.round(percentile(sorted, 50)),
            p95: Math.round(percentile(sorted, 95)),
            max: Math.round(sorted.at(-1) ?? 0),
          },
        ];
      }),
    );
    console.info(`[search perf] latency (ms): ${JSON.stringify(report)}`);

    expect(percentile(all, 95)).toBeLessThan(P95_BUDGET_MS);
  }, 120_000);
});
