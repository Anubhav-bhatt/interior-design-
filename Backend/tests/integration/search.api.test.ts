import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { encodeCursor } from "../../src/modules/catalog/catalog.schemas.ts";
import type { SearchResponse, SuggestionsResponse } from "../../src/modules/search/search.types.ts";
import {
  createCatalogApp,
  getJson,
  openTestDatabase,
  serve,
  type RunningApp,
  type TestDatabase,
} from "../support/integration.ts";
import { PUBLIC_PRODUCT_SLUGS, seedSyntheticCatalog } from "../support/synthetic-catalog.ts";

interface ErrorBody {
  error: { code: string; details?: { path: string; message: string }[] };
}

/** Words that only appear in internal columns or in fixtures that must stay hidden. */
const INTERNAL =
  /onHand|on_hand|reserved|salesStatus|sales_status|"status"|createdAt|updatedAt|publishedAt|"position"|Indigo|Hidden|unreleased|draft/i;

/*
 * The synthetic fixtures (see tests/support/synthetic-catalog.ts), as search sees them:
 *
 *   plain-weave     Wool, flat weave, Chalk/ivory: 120×180 ₹48,000 (4 in stock),
 *                   160×230 ₹78,000 (none), 200×300 ₹1,25,000 (2)
 *   colour-study    Wool + Silk, hand-tufted, 160×230 ₹96,000 in Moss, Clay, Slate
 *                   (in stock); an Indigo variant is a draft
 *   one-of-a-kind   Wool, hand-knotted, Madder Field (red) 247×339 ₹4,25,000 (1)
 *   paused-runner   Jute, hand-loomed, Oat (beige) runner 80×300 ₹36,000, paused
 *   sold-out        no material, Ash (grey): 160×230 ₹64,000 (none),
 *                   round 200 ₹71,000 (no stock row), 240×340 ₹1,12,000 paused
 */
describe("product discovery API", () => {
  let db: TestDatabase;
  let app: RunningApp;
  let api: string;

  const search = async (query = ""): Promise<SearchResponse> => {
    const { status, body, text } = await getJson<SearchResponse>(`${api}/search${query}`);
    expect(status, text).toBe(200);
    return body;
  };
  const slugs = async (query = ""): Promise<string[]> =>
    (await search(query)).data.map((product) => product.slug.replace("synthetic-", ""));
  const rejected = async (query: string): Promise<ErrorBody["error"]> => {
    const { status, body } = await getJson<ErrorBody>(`${api}/search${query}`);
    expect(status).toBe(400);
    return body.error;
  };
  /** Every page of a search, following cursors, `limit` at a time. */
  const walk = async (query: string, limit: number): Promise<string[]> => {
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const separator = query === "" ? "?" : "&";
      const page: SearchResponse = await search(
        `${query}${separator}limit=${limit}${cursor === null ? "" : `&cursor=${cursor}`}`,
      );
      seen.push(...page.data.map((product) => product.slug.replace("synthetic-", "")));
      cursor = page.page.nextCursor;
    } while (cursor !== null);
    return seen;
  };

  beforeAll(async () => {
    db = await openTestDatabase("search");
    expect(await seedSyntheticCatalog(db.database.orm)).toBe("seeded");
    app = await serve(createCatalogApp(db.database));
    api = `${app.baseUrl}/api/v1`;
  });

  afterAll(async () => {
    await app.close();
    await db.close();
  });

  describe("browsing without a query", () => {
    it("lists exactly what /products lists, in the same order", async () => {
      const body = await search();

      expect(body.data.map((product) => product.slug)).toEqual(PUBLIC_PRODUCT_SLUGS);
      expect(body.meta).toEqual({ terms: [], sort: "newest", total: 5 });
      expect(body.page).toEqual({ limit: 24, hasMore: false, nextCursor: null });
    });

    it("exposes no internal field and nothing from hidden fixtures", async () => {
      const { text } = await getJson(`${api}/search`);

      expect(text).not.toMatch(INTERNAL);
    });
  });

  describe("text search", () => {
    it("finds a product by one word of its name", async () => {
      expect(await slugs("?q=weave")).toEqual(["plain-weave"]);
    });

    it("requires every word, wherever each one is found", async () => {
      // "wool" is a material, "silk" another, "study" in the name.
      expect(await slugs("?q=wool%20silk")).toEqual(["colour-study"]);
      expect(await slugs("?q=study%20jute")).toEqual([]);
    });

    it("ignores case, punctuation and repeated words", async () => {
      const expected = await slugs("?q=plain%20weave");

      expect(await slugs("?q=PLAIN%20Weave")).toEqual(expected);
      expect(await slugs("?q=%20%20plain---weave!!%20plain%20")).toEqual(expected);
    });

    it("matches word beginnings while typing and stemmed forms", async () => {
      expect(await slugs("?q=jut")).toEqual(["paused-runner"]);
      expect(await slugs("?q=knotted")).toEqual(["one-of-a-kind"]);
      expect(await slugs("?q=knots")).toEqual(["one-of-a-kind"]);
    });

    it("searches materials, construction, colours, sizes' shapes, collections, categories and SKUs", async () => {
      expect(await slugs("?q=silk")).toEqual(["colour-study"]);
      expect(await slugs("?q=madder")).toEqual(["one-of-a-kind"]);
      expect(await slugs("?q=round")).toEqual(["sold-out"]);
      expect(await slugs("?q=runners")).toEqual(["paused-runner"]);
      expect(await slugs("?q=SYN-OOAK-0001")).toEqual(["one-of-a-kind"]);
      expect((await slugs("?q=monsoon")).sort()).toEqual(
        ["colour-study", "plain-weave", "sold-out"].sort(),
      );
    });

    it("never finds hidden products, draft variants or unpublished collections", async () => {
      for (const q of ["hidden", "draft", "archived", "indigo", "unreleased", "SYN-HIDDEN-0001"]) {
        expect(await slugs(`?q=${q}`), q).toEqual([]);
      }
    });

    it("treats operators and SQL as plain words", async () => {
      for (const q of [
        "'; DROP TABLE products; --",
        "wool' OR 1=1 --",
        "wool & !silk | jute:*",
        "(plain) <-> weave",
        "%_\\",
      ]) {
        const { status } = await getJson(`${api}/search?q=${encodeURIComponent(q)}`);
        expect([200, 400], q).toContain(status);
      }
      expect(await slugs("?q=wool%20%26%20!silk")).toEqual(["colour-study"]);
      const { rows } = await db.admin.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM products",
      );
      expect(rows[0]?.n).toBe(8);
    });

    it("ranks by relevance: a whole-name match, then name words, then weaker fields", async () => {
      const client = await db.admin.connect();
      try {
        await client.query("BEGIN");
        // Three extra public products that all contain "Lantern" somewhere.
        await client.query(`
          INSERT INTO products (slug, name, description, product_type, status, published_at)
          VALUES ('synthetic-lantern', 'Lantern', 'Synthetic test fixture.', 'standard', 'published', '2026-02-01'),
                 ('synthetic-lantern-grid', 'Lantern Grid', 'Synthetic test fixture.', 'standard', 'published', '2026-02-02'),
                 ('synthetic-quiet-field', 'Quiet Field', 'A lantern motif. Synthetic test fixture.', 'standard', 'published', '2026-02-03')`);
        await client.query(`
          INSERT INTO product_variants (product_id, product_type, sku, status, color_name, color_family, shape, width_mm, length_mm, price_paise)
          SELECT id, 'standard', upper(replace(slug, 'synthetic-', 'SYN-')), 'published', 'Chalk', 'ivory', 'rectangle', 1600, 2300, 5000000
          FROM products WHERE slug IN ('synthetic-lantern', 'synthetic-lantern-grid', 'synthetic-quiet-field')`);
        await client.query("COMMIT");

        expect(await slugs("?q=lantern")).toEqual(["lantern", "lantern-grid", "quiet-field"]);
        expect(await slugs("?q=lantern%20grid")).toEqual(["lantern-grid"]);
      } finally {
        await client.query("ROLLBACK").catch(() => undefined);
        await client.query(
          "DELETE FROM product_variants WHERE sku IN ('SYN-LANTERN', 'SYN-LANTERN-GRID', 'SYN-QUIET-FIELD')",
        );
        await client.query(
          "DELETE FROM products WHERE slug IN ('synthetic-lantern', 'synthetic-lantern-grid', 'synthetic-quiet-field')",
        );
        client.release();
      }
    });
  });

  describe("filters", () => {
    it("material: any of the chosen materials", async () => {
      expect((await slugs("?material=wool")).sort()).toEqual(
        ["colour-study", "one-of-a-kind", "plain-weave"].sort(),
      );
      expect((await slugs("?material=jute&material=wool")).length).toBe(4);
      expect(await slugs("?material=bamboo")).toEqual([]);
    });

    it("different filters must all hold", async () => {
      expect(await slugs("?material=wool&color=red")).toEqual(["one-of-a-kind"]);
      expect(await slugs("?material=wool&construction=flat_weave")).toEqual(["plain-weave"]);
    });

    it("size, colour, shape and price", async () => {
      expect((await slugs("?size=160x230")).sort()).toEqual(
        ["colour-study", "plain-weave", "sold-out"].sort(),
      );
      expect(await slugs("?size=200x200")).toEqual(["sold-out"]);
      expect(await slugs("?shape=runner")).toEqual(["paused-runner"]);
      expect((await slugs("?color=grey")).sort()).toEqual(["colour-study", "sold-out"].sort());
      expect((await slugs("?min_price=60000&max_price=80000")).sort()).toEqual(
        ["plain-weave", "sold-out"].sort(),
      );
    });

    it("availability", async () => {
      expect((await slugs("?availability=in_stock")).sort()).toEqual(
        ["colour-study", "one-of-a-kind", "plain-weave"].sort(),
      );
      expect((await slugs("?availability=unavailable")).sort()).toEqual(
        ["paused-runner", "sold-out"].sort(),
      );
    });

    it("category includes its sub-categories; collection only published ones", async () => {
      expect((await slugs("?category=synthetic-rugs")).length).toBe(4);
      expect(await slugs("?category=synthetic-runners")).toEqual(["paused-runner"]);
      expect(await slugs("?collection=synthetic-unreleased-edit")).toEqual([]);
      expect((await slugs("?collection=synthetic-studio-neutrals")).sort()).toEqual(
        ["colour-study", "one-of-a-kind"].sort(),
      );
    });

    it("tests size, colour, price and availability against one and the same variant", async () => {
      // plain-weave has 160×230 (none in stock) and other sizes in stock: no single variant qualifies.
      expect(await slugs("?size=160x230&availability=in_stock")).toEqual(["colour-study"]);
      // Its 200×300 costs ₹1,25,000; its ₹48,000 variant is another size.
      expect(await slugs("?size=200x300&max_price=100000")).toEqual([]);
      // sold-out's 240×340 is paused; its other grey variants have no stock.
      expect(await slugs("?size=240x340&color=grey&availability=in_stock")).toEqual([]);
      // colour-study is grey (Slate) in 160×230, which is in stock.
      expect(await slugs("?size=160x230&color=grey&availability=in_stock")).toEqual([
        "colour-study",
      ]);
    });

    it("reports the variants that matched: the cheapest SKU and their price range", async () => {
      const [soldOut] = (await search("?min_price=60000&max_price=80000&color=grey")).data;
      expect(soldOut?.match).toEqual({
        sku: "SYN-SOLD-ASH-160X230",
        count: 2,
        price: { currency: "INR", fromPaise: 6_400_000, toPaise: 7_100_000 },
      });
      // The product's own range is unchanged by filters.
      expect(soldOut?.price).toEqual({
        currency: "INR",
        fromPaise: 6_400_000,
        toPaise: 11_200_000,
      });

      const [plain] = (await search("?size=200x300")).data;
      expect(plain?.match.sku).toBe("SYN-PLAIN-CHALK-200X300");
    });

    it("rejects invalid filters with a field-level 400", async () => {
      const cases: [string, string][] = [
        ["?min_price=90000&max_price=10000", "min_price"],
        ["?min_price=-5", "min_price"],
        ["?min_price=1.5", "min_price"],
        ["?max_price=99999999999", "max_price"],
        ["?size=160x", "size"],
        ["?size=0x230", "size"],
        ["?size=160.25x230", "size"],
        ["?color=fuchsia", "color"],
        ["?shape=hexagon", "shape"],
        ["?availability=soon", "availability"],
        ["?material=Wool!", "material"],
        [
          `?material=${Array.from({ length: 25 }, (_, n) => `m${n}`).join("&material=")}`,
          "material",
        ],
        ["?sort=popular", "sort"],
        ["?sort=relevance", "sort"],
        ["?limit=999", "limit"],
        ["?colour=red", "(request)"],
      ];
      for (const [query, path] of cases) {
        const error = await rejected(query);
        expect(error.code, query).toBe("VALIDATION_ERROR");
        expect(error.details?.map((detail) => detail.path) ?? [], query).toContain(path);
      }
    });

    it("rejects queries that are too long or contain no words", async () => {
      expect((await rejected(`?q=${"a".repeat(101)}`)).details?.[0]?.path).toBe("q");
      expect((await rejected("?q=%21%21%21")).details?.[0]?.path).toBe("q");
      // Blank means "no query".
      expect(await slugs("?q=%20%20")).toHaveLength(5);
    });
  });

  describe("sorting and pagination", () => {
    it("orders by the lowest matching price, both ways", async () => {
      const ascending = [
        "paused-runner",
        "plain-weave",
        "sold-out",
        "colour-study",
        "one-of-a-kind",
      ];
      expect(await slugs("?sort=price-asc")).toEqual(ascending);
      expect(await slugs("?sort=price-desc")).toEqual([...ascending].reverse());
      // With a size chosen, plain-weave's matching price is ₹78,000, above sold-out's ₹64,000.
      expect(await slugs("?size=160x230&sort=price-asc")).toEqual([
        "sold-out",
        "plain-weave",
        "colour-study",
      ]);
    });

    it("orders by name", async () => {
      expect(await slugs("?sort=name-asc")).toEqual([
        "colour-study",
        "one-of-a-kind",
        "paused-runner",
        "plain-weave",
        "sold-out",
      ]);
    });

    it.each(["", "?sort=price-asc", "?sort=price-desc", "?sort=name-asc", "?q=synthetic"])(
      "pages %s one product at a time without repeats or gaps",
      async (query) => {
        const all = await slugs(query);
        expect(await walk(query, 1)).toEqual(all);
        expect(await walk(query, 2)).toEqual(all);
      },
    );

    it("computes counts with the first page only", async () => {
      const first = await search("?limit=2");
      expect(first.facets).not.toBeNull();
      const next = await search(`?limit=2&cursor=${first.page.nextCursor ?? ""}`);

      expect(next.facets).toBeNull();
      expect(next.meta.total).toBeNull();
    });

    it("refuses a cursor from another search, another order or another endpoint", async () => {
      const { page } = await search("?material=wool&limit=1");
      const cursor = page.nextCursor ?? "";

      for (const query of [
        `?material=silk&limit=1&cursor=${cursor}`,
        `?material=wool&sort=price-asc&limit=1&cursor=${cursor}`,
        `?material=wool&q=wool&limit=1&cursor=${cursor}`,
      ]) {
        expect((await rejected(query)).details?.[0]?.path, query).toBe("cursor");
      }
      for (const bad of [
        "not-a-cursor",
        encodeCursor({ k: "p", t: 0, id: "00000000-0000-0000-0000-000000000000" }),
        encodeCursor({ k: "s", o: "newest", f: "0".repeat(16), id: "x", t: 0 }),
        encodeCursor({
          k: "s",
          o: "relevance",
          f: "0".repeat(16),
          id: "00000000-0000-0000-0000-000000000000",
          r: "1e3",
          t: 0,
        }),
      ]) {
        expect((await rejected(`?cursor=${bad}`)).details?.[0]?.path, bad).toBe("cursor");
      }
    });
  });

  describe("facet counts", () => {
    it("counts only public products and public values", async () => {
      const { facets, meta } = await search();

      expect(meta.total).toBe(5);
      expect(facets?.materials).toEqual([
        { value: "jute", label: "Jute", count: 1 },
        { value: "silk", label: "Silk", count: 1 },
        { value: "wool", label: "Wool", count: 3 },
      ]);
      expect(facets?.colors.map((facet) => facet.value)).not.toContain("blue");
      expect(facets?.collections.map((facet) => [facet.value, facet.count])).toEqual([
        ["synthetic-monsoon-edit", 3],
        ["synthetic-studio-neutrals", 2],
      ]);
      expect(facets?.categories.map((facet) => [facet.value, facet.count])).toEqual([
        ["synthetic-rugs", 4],
        ["synthetic-runners", 1],
      ]);
      expect(facets?.sizes.map((facet) => [facet.value, facet.count])).toEqual([
        ["120x180", 1],
        ["80x300", 1],
        ["160x230", 3],
        ["200x200", 1],
        ["200x300", 1],
        ["240x340", 1],
        ["247x339", 1],
      ]);
      expect(facets?.availability).toEqual([
        { value: "in_stock", label: null, count: 3 },
        { value: "out_of_stock", label: null, count: 2 },
        { value: "unavailable", label: null, count: 2 },
      ]);
      expect(facets?.price).toEqual({ currency: "INR", minPaise: 3_600_000, maxPaise: 42_500_000 });
    });

    it("counts each facet under every other filter, but not its own", async () => {
      const { facets, meta } = await search("?material=wool");

      expect(meta.total).toBe(3);
      // Other materials remain choosable, with what they would add.
      expect(facets?.materials.map((facet) => [facet.value, facet.count])).toEqual([
        ["jute", 1],
        ["silk", 1],
        ["wool", 3],
      ]);
      // Colours are counted among wool products only.
      expect(facets?.colors.find((facet) => facet.value === "beige")).toBeUndefined();
    });

    it("applies the variant rule to counts as well", async () => {
      const { facets } = await search("?size=160x230");

      expect(facets?.availability).toEqual([
        { value: "in_stock", label: null, count: 1 },
        { value: "out_of_stock", label: null, count: 2 },
      ]);
    });

    it("returns zero results with counts that still allow undoing a filter", async () => {
      const { data, meta, facets } = await search("?material=wool&shape=runner");

      expect(data).toEqual([]);
      expect(meta.total).toBe(0);
      expect(facets?.shapes.map((facet) => facet.value)).toContain("rectangle");
    });
  });

  describe("GET /search/suggestions", () => {
    const suggest = async (q: string): Promise<SuggestionsResponse["data"]> => {
      const { status, body } = await getJson<SuggestionsResponse>(
        `${api}/search/suggestions?q=${encodeURIComponent(q)}`,
      );
      expect(status).toBe(200);
      return body.data;
    };

    it("offers products and the catalogue's own names for a word being typed", async () => {
      const jute = await suggest("jut");
      expect(jute.products.map((product) => product.slug)).toEqual(["synthetic-paused-runner"]);
      expect(jute.refinements).toEqual([{ kind: "material", value: "jute", label: "Jute" }]);

      expect((await suggest("monso")).refinements).toEqual([
        {
          kind: "collection",
          value: "synthetic-monsoon-edit",
          label: "Synthetic Monsoon Edit (test fixture)",
        },
      ]);
      expect((await suggest("ivo")).refinements).toEqual([
        { kind: "color", value: "ivory", label: null },
      ]);
      expect((await suggest("hand kn")).refinements).toEqual([
        { kind: "construction", value: "hand_knotted", label: null },
      ]);
    });

    it("is bounded and never suggests anything hidden", async () => {
      expect((await suggest("synthetic")).products.length).toBeLessThanOrEqual(6);
      for (const q of ["unreleased", "hidden", "draft", "indigo", "blue"]) {
        const result = await suggest(q);
        expect(result.products, q).toEqual([]);
        expect(result.refinements, q).toEqual([]);
      }
    });

    it("validates its query", async () => {
      for (const query of ["", "?q=", `?q=${"a".repeat(101)}`, "?q=%3F%3F", "?q=a&limit=3"]) {
        const { status } = await getJson(`${api}/search/suggestions${query}`);
        expect(status, query).toBe(400);
      }
    });
  });

  describe("the search document follows the catalogue", () => {
    it("tracks renamed materials, unpublished collections and newly published variants", async () => {
      const client = await db.admin.connect();
      try {
        await client.query("UPDATE materials SET name = 'Merino Wool' WHERE slug = 'wool'");
        expect((await slugs("?q=merino")).length).toBe(3);

        await client.query(
          "UPDATE collections SET status = 'draft' WHERE slug = 'synthetic-studio-neutrals'",
        );
        expect(await slugs("?q=neutrals")).toEqual([]);

        await client.query(
          "UPDATE product_variants SET status = 'published' WHERE sku = 'SYN-STUDY-INDIGO-160X230'",
        );
        expect(await slugs("?q=indigo")).toEqual(["colour-study"]);
      } finally {
        await client.query("UPDATE materials SET name = 'Wool' WHERE slug = 'wool'");
        await client.query(
          "UPDATE collections SET status = 'published' WHERE slug = 'synthetic-studio-neutrals'",
        );
        await client.query(
          "UPDATE product_variants SET status = 'draft' WHERE sku = 'SYN-STUDY-INDIGO-160X230'",
        );
        client.release();
      }
      expect(await slugs("?q=merino")).toEqual([]);
      expect(await slugs("?q=indigo")).toEqual([]);
      expect((await slugs("?q=neutrals")).length).toBe(2);
    });

    it("changes no catalogue row while maintaining documents", async () => {
      const { rows } = await db.admin.query<{ prices: string; stock: string }>(
        `SELECT (SELECT sum(price_paise) FROM product_variants)::text AS prices,
                (SELECT sum(on_hand) FROM inventory_levels)::text AS stock`,
      );
      await db.admin.query("SELECT product_search_refresh(ARRAY(SELECT id FROM products))");
      const { rows: after } = await db.admin.query<{ prices: string; stock: string }>(
        `SELECT (SELECT sum(price_paise) FROM product_variants)::text AS prices,
                (SELECT sum(on_hand) FROM inventory_levels)::text AS stock`,
      );

      expect(after).toEqual(rows);
    });
  });
});
