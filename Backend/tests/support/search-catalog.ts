/*
 * A varied SYNTHETIC catalogue for search and filter benchmarks. Generated
 * inside PostgreSQL, deterministically, and only ever loaded into a disposable
 * test database.
 *
 * Unlike `large-catalog.ts`, names, colours, sizes and shapes vary, so text
 * relevance and variant-level filters behave as they would on a real range.
 * For `productCount` = 10,000:
 *   10,000 products   (88% published; 1 in 7 one-of-a-kind)
 *   ~35,700 variants  (standard products: 2 colours × 2 sizes; some drafts, some paused)
 *   names from 20 × 12 words, 10 colours in 7 families, 8 standard sizes in 3 shapes,
 *   6 materials, 6 constructions, 3 categories (two nested), 20 published + 2 draft collections
 */
import type pg from "pg";

export const SEARCH_WORDS = {
  first: [
    "Saffron",
    "Monsoon",
    "Deccan",
    "Malabar",
    "Kashi",
    "Harbour",
    "Terrace",
    "Courtyard",
    "Dune",
    "Ember",
    "Stone",
    "Linen",
    "Tide",
    "Orchard",
    "Meadow",
    "Basalt",
    "Marble",
    "Jaipur",
    "Kutch",
    "Konkan",
  ],
  second: [
    "Field",
    "Grid",
    "Lattice",
    "Stripe",
    "Border",
    "Medallion",
    "Ridge",
    "Plain",
    "Weave",
    "Knot",
    "Bloom",
    "Arch",
  ],
} as const;

const NUMBERED = `(
  SELECT id, slug, product_type, substr(slug, 18)::int AS n
  FROM products WHERE slug LIKE 'synthetic-search-%'
)`;

const array = (values: readonly string[]): string =>
  `ARRAY[${values.map((value) => `'${value}'`).join(", ")}]`;

export async function seedSearchCatalog(
  client: pg.ClientBase,
  productCount: number,
): Promise<void> {
  await client.query("BEGIN");
  try {
    await client.query(`
      INSERT INTO materials (slug, name) VALUES
        ('wool', 'Wool'), ('silk', 'Silk'), ('jute', 'Jute'),
        ('cotton', 'Cotton'), ('viscose', 'Viscose'), ('linen', 'Linen')`);

    await client.query(`
      WITH root AS (
        INSERT INTO categories (slug, name) VALUES ('synthetic-rugs', 'Rugs') RETURNING id
      )
      INSERT INTO categories (slug, name, parent_id)
      SELECT x.slug, x.name, root.id FROM root,
        (VALUES ('synthetic-runners', 'Runners'), ('synthetic-round-rugs', 'Round rugs')) AS x(slug, name)`);

    await client.query(`
      INSERT INTO collections (slug, name, description, status, published_at, position)
      SELECT 'synthetic-edit-' || lpad(n::text, 2, '0'),
             (${array(SEARCH_WORDS.first)})[1 + n % 20] || ' Edit ' || n,
             'Generated for benchmarks. Not real merchandise.',
             (CASE WHEN n > 20 THEN 'draft' ELSE 'published' END)::publication_status,
             timestamptz '2026-01-01T00:00:00Z', n
      FROM generate_series(1, 22) AS n`);

    await client.query(
      `INSERT INTO products
         (slug, name, description, product_type, status, published_at, category_id,
          construction, pile_height_mm, thickness_mm)
       SELECT 'synthetic-search-' || lpad(n::text, 5, '0'),
              (${array(SEARCH_WORDS.first)})[1 + n % 20] || ' ' ||
                (${array(SEARCH_WORDS.second)})[1 + (n / 20) % 12] || ' ' || n,
              'A ' || (ARRAY['quiet', 'graphic', 'textured', 'tonal', 'bordered'])[1 + n % 5] ||
                ' piece from the ' || (${array(SEARCH_WORDS.first)})[1 + (n * 7) % 20] ||
                ' family. Generated for benchmarks. Not real merchandise.',
              (CASE WHEN n % 7 = 0 THEN 'one_of_a_kind' ELSE 'standard' END)::product_type,
              (CASE WHEN n % 10 = 0 THEN 'draft' WHEN n % 50 = 7 THEN 'archived' ELSE 'published' END)::publication_status,
              timestamptz '2026-01-01T00:00:00Z' + n * interval '1 minute',
              (SELECT id FROM categories WHERE slug =
                 (ARRAY['synthetic-rugs', 'synthetic-rugs', 'synthetic-runners', 'synthetic-round-rugs'])[1 + n % 4]),
              (ARRAY['hand_knotted', 'hand_tufted', 'hand_woven', 'hand_loomed', 'flat_weave', 'machine_made'])[1 + n % 6]::construction,
              4 + n % 14, 6 + n % 12
       FROM generate_series(1, $1::int) AS n`,
      [productCount],
    );

    // Standard products: two colours × two sizes. One-of-a-kind pieces: one variant.
    await client.query(`
      INSERT INTO product_variants
        (product_id, product_type, sku, status, sales_status, color_name, color_family,
         shape, width_mm, length_mm, price_paise, position)
      SELECT p.id, p.product_type,
             'SRCH-' || lpad(p.n::text, 5, '0') || '-' || c.ord || s.ord,
             (CASE WHEN c.slot = 2 AND s.slot = 2 AND p.n % 5 = 0 THEN 'draft' ELSE 'published' END)::publication_status,
             (CASE WHEN p.n % 23 = 0 AND s.slot = 1 THEN 'paused' ELSE 'active' END)::sales_status,
             c.name, c.family::color_family, s.shape::variant_shape, s.width_mm, s.length_mm,
             s.base_paise + (p.n % 100) * 25000 + c.ord * 100000,
             (c.slot - 1) * 2 + s.slot - 1
      FROM ${NUMBERED} AS p
      CROSS JOIN LATERAL (
        SELECT slot, ord, name, family FROM (VALUES
          (0, 'Ivory', 'ivory'), (1, 'Chalk', 'ivory'), (2, 'Sand', 'beige'), (3, 'Oat', 'beige'),
          (4, 'Slate', 'grey'), (5, 'Ash', 'grey'), (6, 'Indigo', 'blue'), (7, 'Moss', 'green'),
          (8, 'Madder', 'red'), (9, 'Rust', 'orange')) AS colours(ord, name, family)
        JOIN (VALUES (1, p.n % 10), (2, (p.n * 3 + 1) % 10)) AS pick(slot, idx) ON pick.idx = colours.ord
      ) AS c
      CROSS JOIN LATERAL (
        SELECT slot, ord, shape, width_mm, length_mm, base_paise FROM (VALUES
          (0, 'rectangle', 1200, 1800, 3500000::bigint), (1, 'rectangle', 1600, 2300, 6200000),
          (2, 'rectangle', 2000, 3000, 9800000), (3, 'rectangle', 2400, 3400, 14200000),
          (4, 'rectangle', 2500, 3500, 15800000), (5, 'runner', 800, 2500, 2900000),
          (6, 'round', 2000, 2000, 8400000), (7, 'rectangle', 3000, 4000, 21500000)) AS sizes(ord, shape, width_mm, length_mm, base_paise)
        JOIN (VALUES (1, p.n % 8), (2, (p.n + 3) % 8)) AS pick(slot, idx) ON pick.idx = sizes.ord
      ) AS s
      WHERE p.product_type = 'standard' OR (c.slot = 1 AND s.slot = 1)`);

    await client.query(`
      INSERT INTO inventory_levels (variant_id, product_type, on_hand)
      SELECT id, product_type,
             CASE WHEN product_type = 'one_of_a_kind' THEN abs(hashtext(sku)) % 2
                  ELSE abs(hashtext(sku)) % 6 END
      FROM product_variants WHERE sku LIKE 'SRCH-%'`);

    await client.query(`
      INSERT INTO product_media (product_id, media_type, storage_key, alt_text, width_px, height_px, position)
      SELECT p.id, 'image', 'synthetic/' || p.slug || '/1.jpg', 'Synthetic placeholder for ' || p.slug,
             2400, 3000, 0
      FROM ${NUMBERED} AS p`);

    await client.query(`
      INSERT INTO product_materials (product_id, material_id, percentage, position)
      SELECT p.id, m.id, CASE WHEN x.pos = 0 AND p.n % 3 <> 0 THEN 80 WHEN x.pos = 0 THEN NULL ELSE 20 END, x.pos
      FROM ${NUMBERED} AS p
      CROSS JOIN (VALUES (0), (1)) AS x(pos)
      JOIN (SELECT id, row_number() OVER (ORDER BY slug) - 1 AS idx FROM materials) AS m
        ON m.idx = (p.n + x.pos * 2) % 6
      WHERE x.pos = 0 OR p.n % 3 <> 0`);

    await client.query(`
      INSERT INTO product_collections (product_id, collection_id, position)
      SELECT p.id, c.id, p.n
      FROM ${NUMBERED} AS p
      JOIN (SELECT id, substr(slug, 16)::int AS n FROM collections WHERE slug LIKE 'synthetic-edit-%') AS c
        ON c.n = 1 + p.n % 22 OR c.n = 1 + (p.n * 7 + 3) % 22`);

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
  await client.query("ANALYZE");
}
