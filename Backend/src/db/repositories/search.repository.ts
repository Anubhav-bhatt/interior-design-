import { sql, type SQL } from "drizzle-orm";

import type { SearchCriteria, SearchCursor } from "../../modules/search/search.schemas.ts";
import type { Orm } from "../database.ts";
import {
  SNAPSHOT,
  toPage,
  withSummaryDetails,
  type ProductSummaryRecord,
  type SummaryBase,
} from "./catalog.repository.ts";

/*
 * Product discovery: full-text search, filters, facet counts and suggestions.
 *
 * The same visibility rules as the catalogue apply, in SQL: only published
 * products with a published variant are ever matched, counted or suggested.
 *
 * THE VARIANT RULE. Price, size, colour, shape and availability describe a
 * variant, so they are tested together against one variant: a product matches
 * only if a single published variant satisfies all of them. Material,
 * construction, category and collection describe the product. Within one
 * filter the values are alternatives (OR); different filters must all hold (AND).
 *
 * Every value is a bound parameter. The only text assembled here is fixed SQL.
 */

/** What a customer is told about one variant, as an SQL expression over `v` and `i`. */
const AVAILABILITY = sql`CASE
  WHEN v.sales_status <> 'active' THEN 'unavailable'
  WHEN coalesce(i.on_hand - i.reserved, 0) > 0 THEN 'in_stock'
  ELSE 'out_of_stock' END`;

const TRUE = sql`TRUE`;
const NOTHING = sql``;

const list = (values: readonly (string | number)[]): SQL =>
  sql.join(
    values.map((value) => sql`${value}`),
    sql`, `,
  );

const all = (conditions: readonly (SQL | null)[]): SQL => {
  const present = conditions.filter((condition): condition is SQL => condition !== null);
  return present.length === 0 ? TRUE : sql.join(present, sql` AND `);
};

/**
 * The words of a query as a tsquery. A word matches a document that contains
 * it in stemmed form ("rugs" finds "rug") or that contains a word beginning
 * with it ("jut" finds "jute"); every word must match. `terms` hold letters and
 * digits only (see `searchTerms`), so nothing here is tsquery syntax.
 */
function textQuery(terms: readonly string[]): SQL {
  const words = terms.map((term) => {
    const prefix = term.length >= 2 ? `${term}:*` : term;
    return sql`(to_tsquery('pg_catalog.english', ${term}) || to_tsquery('pg_catalog.simple', ${prefix}))`;
  });
  return sql`(${sql.join(words, sql` && `)})`;
}

/** As `textQuery`, for matching the short names of materials, collections and the like. */
function nameQuery(terms: readonly string[]): SQL {
  const words = terms.map((term) => sql`to_tsquery('pg_catalog.simple', ${`${term}:*`})`);
  return sql`(${sql.join(words, sql` && `)})`;
}

/** Every category paired with itself and each of its descendants. The table is small. */
const CATEGORY_TREE = sql`category_tree (ancestor, descendant) AS (
  SELECT id, id FROM categories
  UNION
  SELECT t.ancestor, c.id FROM category_tree t JOIN categories c ON c.parent_id = t.descendant
)`;

interface VariantConditions {
  price: SQL | null;
  size: SQL | null;
  color: SQL | null;
  shape: SQL | null;
  availability: SQL | null;
}

/** Conditions on one variant `v` (and its stock row `i`, for availability). */
function variantConditions(criteria: SearchCriteria): VariantConditions {
  const price = all([
    criteria.minPricePaise === null ? null : sql`v.price_paise >= ${criteria.minPricePaise}`,
    criteria.maxPricePaise === null ? null : sql`v.price_paise <= ${criteria.maxPricePaise}`,
  ]);
  return {
    price: criteria.minPricePaise === null && criteria.maxPricePaise === null ? null : price,
    size:
      criteria.sizes.length === 0
        ? null
        : sql`(v.width_mm, v.length_mm) IN (${sql.join(
            criteria.sizes.map(
              (size) => sql`(${size.widthMm}::integer, ${size.lengthMm}::integer)`,
            ),
            sql`, `,
          )})`,
    color: criteria.colors.length === 0 ? null : sql`v.color_family IN (${list(criteria.colors)})`,
    shape: criteria.shapes.length === 0 ? null : sql`v.shape IN (${list(criteria.shapes)})`,
    availability:
      criteria.availability.length === 0
        ? null
        : sql`(${AVAILABILITY}) IN (${list(criteria.availability)})`,
  };
}

interface ProductConditions {
  material: SQL | null;
  construction: SQL | null;
  category: SQL | null;
  collection: SQL | null;
}

/** Conditions on one product `p`. `category` needs `CATEGORY_TREE` in scope. */
function productConditions(criteria: SearchCriteria): ProductConditions {
  return {
    material:
      criteria.materials.length === 0
        ? null
        : sql`EXISTS (
            SELECT 1 FROM product_materials pm JOIN materials m ON m.id = pm.material_id
            WHERE pm.product_id = p.id AND m.slug IN (${list(criteria.materials)}))`,
    construction:
      criteria.constructions.length === 0
        ? null
        : sql`p.construction IN (${list(criteria.constructions)})`,
    category:
      criteria.categories.length === 0
        ? null
        : sql`p.category_id IN (
            SELECT t.descendant FROM category_tree t JOIN categories a ON a.id = t.ancestor
            WHERE a.slug IN (${list(criteria.categories)}))`,
    collection:
      criteria.collections.length === 0
        ? null
        : sql`EXISTS (
            SELECT 1 FROM product_collections pc JOIN collections c ON c.id = pc.collection_id
            WHERE pc.product_id = p.id AND c.status = 'published'
              AND c.slug IN (${list(criteria.collections)}))`,
  };
}

/**
 * Relevance: PostgreSQL's weighted rank of the document (name and SKU count
 * most, then materials and the like, then colours, then the description), with
 * a product whose whole name is the query placed first and one whose name
 * begins with it next. Rounded to an exact decimal so a cursor can hold it.
 */
function relevance(terms: readonly string[]): SQL {
  const phrase = terms.join(" ");
  const name = sql`btrim(regexp_replace(lower(p.name), '[^[:alnum:]]+', ' ', 'g'))`;
  return sql`round((ts_rank(s.document, ${textQuery(terms)})
    + CASE WHEN ${name} = ${phrase} THEN 100
           WHEN ${name} LIKE ${`${phrase}%`} THEN 50
           ELSE 0 END)::numeric, 6)`;
}

interface Ordering {
  orderBy: SQL;
  after: SQL | null;
}

const timestamp = (ms: number): string => new Date(ms).toISOString();

/** Every order ends in the product ID, so no two rows ever compare equal. */
function ordering(criteria: SearchCriteria, cursor: SearchCursor | null): Ordering {
  switch (criteria.sort) {
    case "newest":
      return {
        orderBy: sql`p.published_at DESC, p.id DESC`,
        after:
          cursor?.o === "newest"
            ? sql`(p.published_at, p.id) < (${timestamp(cursor.t)}::timestamptz, ${cursor.id}::uuid)`
            : null,
      };
    case "price-asc":
      return {
        orderBy: sql`m.min_price ASC, p.id ASC`,
        after:
          cursor?.o === "price-asc"
            ? sql`(m.min_price, p.id) > (${cursor.p}::bigint, ${cursor.id}::uuid)`
            : null,
      };
    case "price-desc":
      return {
        orderBy: sql`m.min_price DESC, p.id DESC`,
        after:
          cursor?.o === "price-desc"
            ? sql`(m.min_price, p.id) < (${cursor.p}::bigint, ${cursor.id}::uuid)`
            : null,
      };
    case "name-asc":
      return {
        orderBy: sql`p.name ASC, p.id ASC`,
        after:
          cursor?.o === "name-asc"
            ? sql`(p.name, p.id) > (${cursor.n}::text, ${cursor.id}::uuid)`
            : null,
      };
    case "relevance": {
      const score = relevance(criteria.terms);
      return {
        orderBy: sql`${score} DESC, p.published_at DESC, p.id DESC`,
        after:
          cursor?.o === "relevance"
            ? sql`(${score}, p.published_at, p.id) < (${cursor.r}::numeric, ${timestamp(cursor.t)}::timestamptz, ${cursor.id}::uuid)`
            : null,
      };
    }
  }
}

/** The variants of a matched product that satisfy the variant-level filters. */
export interface VariantMatch {
  /** Cheapest matching variant (then first in the product's own order). */
  sku: string;
  count: number;
  minPricePaise: number;
  maxPricePaise: number;
}

export type SearchHitRecord = ProductSummaryRecord & {
  match: VariantMatch;
  /** Exact decimal text; null unless ordered by relevance. */
  score: string | null;
};

export interface FacetValueRecord {
  value: string;
  label: string | null;
  count: number;
}

export interface FacetsRecord {
  /** Products matching the whole search. */
  total: number;
  materials: FacetValueRecord[];
  constructions: FacetValueRecord[];
  categories: FacetValueRecord[];
  collections: FacetValueRecord[];
  colors: FacetValueRecord[];
  shapes: FacetValueRecord[];
  availability: FacetValueRecord[];
  sizes: { widthMm: number; lengthMm: number; count: number }[];
  /** Lowest and highest variant price under every filter except price itself. */
  price: { minPaise: number; maxPaise: number } | null;
}

export interface SearchPageRecord {
  rows: SearchHitRecord[];
  hasMore: boolean;
  facets: FacetsRecord | null;
}

export interface RefinementRecord {
  kind: "material" | "collection" | "category" | "color" | "construction";
  value: string;
  label: string | null;
}

export interface SuggestionsRecord {
  products: ProductSummaryRecord[];
  refinements: RefinementRecord[];
}

export interface SearchRepository {
  search(request: {
    criteria: SearchCriteria;
    limit: number;
    after: SearchCursor | null;
    withFacets: boolean;
  }): Promise<SearchPageRecord>;
  suggest(request: {
    terms: string[];
    productLimit: number;
    refinementLimit: number;
  }): Promise<SuggestionsRecord>;
}

/** A result row as node-postgres returns it: text, numbers (bigint as text) or null. */
type Row = Record<string, string | number | null>;

function pageQuery(criteria: SearchCriteria, limit: number, after: SearchCursor | null): SQL {
  const searching = criteria.terms.length > 0;
  const variant = variantConditions(criteria);
  const product = productConditions(criteria);
  const order = ordering(criteria, after);

  return sql`
    ${product.category === null ? NOTHING : sql`WITH RECURSIVE ${CATEGORY_TREE}`}
    SELECT p.id, p.slug, p.name, p.product_type, p.construction,
           (extract(epoch from p.published_at) * 1000)::bigint AS published_at_ms,
           m.min_price, m.max_price, m.match_count, m.best_sku,
           ${criteria.sort === "relevance" ? sql`(${relevance(criteria.terms)})::text` : sql`NULL::text`} AS score
    FROM products p
    ${searching ? sql`JOIN product_search s ON s.product_id = p.id` : NOTHING}
    CROSS JOIN LATERAL (
      SELECT min(v.price_paise) AS min_price,
             max(v.price_paise) AS max_price,
             count(*)::integer AS match_count,
             (array_agg(v.sku ORDER BY v.price_paise, v.position, v.id))[1] AS best_sku
      FROM product_variants v
      ${variant.availability === null ? NOTHING : sql`LEFT JOIN inventory_levels i ON i.variant_id = v.id`}
      WHERE ${all([
        sql`v.product_id = p.id`,
        sql`v.status = 'published'`,
        variant.price,
        variant.size,
        variant.color,
        variant.shape,
        variant.availability,
      ])}
    ) m
    WHERE ${all([
      sql`p.status = 'published'`,
      sql`m.match_count > 0`,
      searching ? sql`s.document @@ ${textQuery(criteria.terms)}` : null,
      product.material,
      product.construction,
      product.category,
      product.collection,
      order.after,
    ])}
    ORDER BY ${order.orderBy}
    LIMIT ${limit + 1}`;
}

/**
 * One statement for every count on the page. `pf` holds the published
 * products the text query matches, flagged with the product-level filters they
 * pass; `base` holds their published variants, flagged with the variant-level
 * filters (and whether their product passes all product-level ones); `prod`
 * adds whether any one variant passes every variant-level filter. Each facet then counts products under every
 * filter except its own, so choosing a second value in a facet is always
 * possible and its count says how many products that would add.
 */
function facetQuery(criteria: SearchCriteria): SQL {
  const searching = criteria.terms.length > 0;
  const variant = variantConditions(criteria);
  const product = productConditions(criteria);
  const products = (...except: (keyof ProductConditions)[]): SQL =>
    all(
      (["material", "construction", "category", "collection"] as const)
        .filter((key) => !except.includes(key))
        .map((key) => sql.raw(`prod.f_${key}`)),
    );
  const variants = (...except: (keyof VariantConditions)[]): SQL =>
    all(
      (["price", "size", "color", "shape", "availability"] as const)
        .filter((key) => !except.includes(key))
        .map((key) => sql.raw(`b.f_${key}`)),
    );
  // Distinct (product, value) pairs first, then a plain count: hash aggregation
  // instead of a sort per group.
  const perVariant = (facet: string, value: SQL, own: keyof VariantConditions): SQL => sql`
    SELECT ${facet}::text, value, NULL::text, count(*)::integer, NULL::integer
    FROM (SELECT DISTINCT b.product_id, ${value} AS value FROM base b
          WHERE b.f_product AND ${variants(own)}) pairs
    GROUP BY value`;

  return sql`
    WITH RECURSIVE ${CATEGORY_TREE},
    pf AS MATERIALIZED (
      SELECT p.id AS product_id, p.construction::text AS construction, p.category_id,
             ${product.material ?? TRUE} AS f_material,
             ${product.construction ?? TRUE} AS f_construction,
             ${product.category ?? TRUE} AS f_category,
             ${product.collection ?? TRUE} AS f_collection
      FROM products p
      ${searching ? sql`JOIN product_search s ON s.product_id = p.id` : NOTHING}
      WHERE p.status = 'published'
        ${searching ? sql`AND s.document @@ ${textQuery(criteria.terms)}` : NOTHING}
    ),
    base AS MATERIALIZED (
      SELECT v.product_id, v.color_family::text AS color, v.shape::text AS shape,
             v.width_mm, v.length_mm, v.price_paise, ${AVAILABILITY} AS availability,
             ${variant.price ?? TRUE} AS f_price,
             ${variant.size ?? TRUE} AS f_size,
             ${variant.color ?? TRUE} AS f_color,
             ${variant.shape ?? TRUE} AS f_shape,
             ${variant.availability ?? TRUE} AS f_availability,
             (pf.f_material AND pf.f_construction AND pf.f_category AND pf.f_collection) AS f_product
      FROM pf
      JOIN product_variants v ON v.product_id = pf.product_id
      LEFT JOIN inventory_levels i ON i.variant_id = v.id
      WHERE v.status = 'published'
    ),
    prod AS MATERIALIZED (
      SELECT pf.*, matched.any_variant
      FROM pf JOIN (
        SELECT b.product_id, bool_or(${variants()}) AS any_variant FROM base b GROUP BY b.product_id
      ) matched USING (product_id)
    )
    SELECT 'total'::text AS facet, NULL::text AS value, NULL::text AS label, count(*)::integer AS count,
           NULL::integer AS position
    FROM prod WHERE prod.any_variant AND ${products()}
    UNION ALL ${perVariant("color", sql`b.color`, "color")}
    UNION ALL ${perVariant("shape", sql`b.shape`, "shape")}
    UNION ALL ${perVariant("availability", sql`b.availability`, "availability")}
    UNION ALL ${perVariant("size", sql`b.width_mm || 'x' || b.length_mm`, "size")}
    UNION ALL
    SELECT 'price', min(b.price_paise)::text, max(b.price_paise)::text, count(DISTINCT b.product_id)::integer, NULL::integer
    FROM base b
    WHERE b.f_product AND ${variants("price")}
    UNION ALL
    SELECT 'material', m.slug, m.name, count(*)::integer, NULL::integer
    FROM prod JOIN product_materials pm ON pm.product_id = prod.product_id
              JOIN materials m ON m.id = pm.material_id
    WHERE prod.any_variant AND ${products("material")}
    GROUP BY m.slug, m.name
    UNION ALL
    SELECT 'construction', prod.construction, NULL, count(*)::integer, NULL::integer
    FROM prod
    WHERE prod.construction IS NOT NULL AND prod.any_variant AND ${products("construction")}
    GROUP BY prod.construction
    UNION ALL
    SELECT 'collection', c.slug, c.name, count(*)::integer, c.position
    FROM prod JOIN product_collections pc ON pc.product_id = prod.product_id
              JOIN collections c ON c.id = pc.collection_id AND c.status = 'published'
    WHERE prod.any_variant AND ${products("collection")}
    GROUP BY c.slug, c.name, c.position
    UNION ALL
    SELECT 'category', a.slug, a.name, count(DISTINCT prod.product_id)::integer, a.position
    FROM prod JOIN category_tree t ON t.descendant = prod.category_id
              JOIN categories a ON a.id = t.ancestor
    WHERE prod.any_variant AND ${products("category")}
    GROUP BY a.slug, a.name, a.position`;
}

function toFacets(rows: Row[]): FacetsRecord {
  const facets: FacetsRecord = {
    total: 0,
    materials: [],
    constructions: [],
    categories: [],
    collections: [],
    colors: [],
    shapes: [],
    availability: [],
    sizes: [],
    price: null,
  };
  const lists = {
    material: facets.materials,
    construction: facets.constructions,
    category: facets.categories,
    collection: facets.collections,
    color: facets.colors,
    shape: facets.shapes,
    availability: facets.availability,
  } as const;
  const positions = new Map<string, number>();

  for (const row of rows) {
    const facet = String(row.facet);
    const count = Number(row.count);
    const value = row.value === null ? null : String(row.value);
    const label = row.label === null ? null : String(row.label);

    if (facet === "total") facets.total = count;
    else if (facet === "price") {
      if (value !== null && label !== null) {
        facets.price = { minPaise: Number(value), maxPaise: Number(label) };
      }
    } else if (facet === "size") {
      const [widthMm, lengthMm] = (value ?? "").split("x").map(Number);
      if (widthMm !== undefined && lengthMm !== undefined) {
        facets.sizes.push({ widthMm, lengthMm, count });
      }
    } else if (value !== null && facet in lists) {
      lists[facet as keyof typeof lists].push({ value, label, count });
      // Categories and collections keep the order the catalogue gives them.
      if (row.position !== null) positions.set(`${facet}:${value}`, Number(row.position));
    }
  }

  const byLabel = (a: FacetValueRecord, b: FacetValueRecord): number =>
    (a.label ?? a.value).localeCompare(b.label ?? b.value, "en");
  for (const [facet, values] of Object.entries(lists)) {
    const position = (item: FacetValueRecord): number =>
      positions.get(`${facet}:${item.value}`) ?? 0;
    values.sort((a, b) => position(a) - position(b) || byLabel(a, b));
  }
  // Smallest first, as a customer reads a size chart.
  facets.sizes.sort(
    (a, b) =>
      a.widthMm * a.lengthMm - b.widthMm * b.lengthMm ||
      a.widthMm - b.widthMm ||
      a.lengthMm - b.lengthMm,
  );
  return facets;
}

function toBase(row: Row): SummaryBase & { match: VariantMatch; score: string | null } {
  return {
    id: String(row.id),
    slug: String(row.slug),
    name: String(row.name),
    productType: row.product_type as SummaryBase["productType"],
    construction: row.construction as SummaryBase["construction"],
    publishedAtMs: Number(row.published_at_ms),
    match: {
      sku: String(row.best_sku),
      count: Number(row.match_count),
      minPricePaise: Number(row.min_price),
      maxPricePaise: Number(row.max_price),
    },
    score: row.score === null ? null : String(row.score),
  };
}

const PUBLIC_PRODUCT = sql`p.status = 'published' AND EXISTS (
  SELECT 1 FROM product_variants pv WHERE pv.product_id = p.id AND pv.status = 'published')`;

export function createSearchRepository(orm: Orm): SearchRepository {
  return {
    search({ criteria, limit, after, withFacets }) {
      return orm.transaction(async (tx) => {
        const found = await tx.execute(pageQuery(criteria, limit, after));
        const page = toPage(
          (found.rows as Row[]).map((row) => toBase(row)),
          limit,
        );
        const rows = await withSummaryDetails(tx, page.rows);
        const facets = withFacets
          ? toFacets((await tx.execute(facetQuery(criteria))).rows as Row[])
          : null;
        return { rows, hasMore: page.hasMore, facets };
      }, SNAPSHOT);
    },

    suggest({ terms, productLimit, refinementLimit }) {
      return orm.transaction(async (tx) => {
        const score = relevance(terms);
        const found = await tx.execute(sql`
          SELECT p.id, p.slug, p.name, p.product_type, p.construction,
                 (extract(epoch from p.published_at) * 1000)::bigint AS published_at_ms
          FROM products p JOIN product_search s ON s.product_id = p.id
          WHERE ${PUBLIC_PRODUCT} AND s.document @@ ${textQuery(terms)}
          ORDER BY ${score} DESC, p.published_at DESC, p.id DESC
          LIMIT ${productLimit}`);
        const base: SummaryBase[] = (found.rows as Row[]).map((row) => ({
          id: String(row.id),
          slug: String(row.slug),
          name: String(row.name),
          productType: row.product_type as SummaryBase["productType"],
          construction: row.construction as SummaryBase["construction"],
          publishedAtMs: Number(row.published_at_ms),
        }));
        const products = await withSummaryDetails(tx, base);

        // Names in the catalogue's own vocabulary that the words begin, each
        // offered only if a public product would be found by choosing it.
        const names = nameQuery(terms);
        const refinements = await tx.execute(sql`
          WITH RECURSIVE ${CATEGORY_TREE}
          SELECT kind, value, label FROM (
            SELECT 'material' AS kind, m.slug AS value, m.name AS label, 1 AS rank
            FROM materials m
            WHERE to_tsvector('pg_catalog.simple', m.name) @@ ${names}
              AND EXISTS (SELECT 1 FROM product_materials pm JOIN products p ON p.id = pm.product_id
                          WHERE pm.material_id = m.id AND ${PUBLIC_PRODUCT})
            UNION ALL
            SELECT 'collection', c.slug, c.name, 2
            FROM collections c
            WHERE c.status = 'published' AND to_tsvector('pg_catalog.simple', c.name) @@ ${names}
              AND EXISTS (SELECT 1 FROM product_collections pc JOIN products p ON p.id = pc.product_id
                          WHERE pc.collection_id = c.id AND ${PUBLIC_PRODUCT})
            UNION ALL
            SELECT 'category', a.slug, a.name, 3
            FROM categories a
            WHERE to_tsvector('pg_catalog.simple', a.name) @@ ${names}
              AND EXISTS (SELECT 1 FROM category_tree t JOIN products p ON p.category_id = t.descendant
                          WHERE t.ancestor = a.id AND ${PUBLIC_PRODUCT})
            UNION ALL
            SELECT 'color', f.value::text, NULL, 4
            FROM unnest(enum_range(NULL::color_family)) AS f(value)
            WHERE to_tsvector('pg_catalog.simple', f.value::text) @@ ${names}
              AND EXISTS (SELECT 1 FROM product_variants v JOIN products p ON p.id = v.product_id
                          WHERE v.color_family = f.value AND v.status = 'published' AND p.status = 'published')
            UNION ALL
            SELECT 'construction', f.value::text, NULL, 5
            FROM unnest(enum_range(NULL::construction)) AS f(value)
            WHERE to_tsvector('pg_catalog.simple', replace(f.value::text, '_', ' ')) @@ ${names}
              AND EXISTS (SELECT 1 FROM products p WHERE p.construction = f.value AND ${PUBLIC_PRODUCT})
          ) matches
          ORDER BY rank, coalesce(label, value)
          LIMIT ${refinementLimit}`);

        return {
          products,
          refinements: (refinements.rows as Row[]).map((row) => ({
            kind: String(row.kind) as RefinementRecord["kind"],
            value: String(row.value),
            label: row.label === null ? null : String(row.label),
          })),
        };
      }, SNAPSHOT);
    },
  };
}
