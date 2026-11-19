/*
 * A large SYNTHETIC catalogue for query-plan and latency tests. Generated
 * entirely inside PostgreSQL, deterministically, so every run measures the
 * same data. Only ever loaded into a disposable test database.
 *
 * For `productCount` = 10,000 this produces roughly:
 *   10,000 products   (about 88% published, 10% draft, 2% archived; 1 in 7 one-of-a-kind)
 *   35,700 variants   (four sizes per standard product, one per unique piece; some drafts)
 *   35,700 inventory rows
 *   30,000 media rows (three per product)
 *   20,000 material links
 *   ~19,000 collection links across 20 collections (~950 products per collection)
 */
import type pg from "pg";

const NUMBERED_PRODUCTS = `(
  SELECT id, slug, name, product_type, substr(slug, 15)::int AS n
  FROM products WHERE slug LIKE 'synthetic-rug-%'
)`;

export async function seedLargeCatalog(client: pg.ClientBase, productCount: number): Promise<void> {
  await client.query("BEGIN");
  try {
    await client.query(`
      INSERT INTO materials (slug, name) VALUES
        ('wool', 'Wool'), ('silk', 'Silk'), ('jute', 'Jute'),
        ('cotton', 'Cotton'), ('viscose', 'Viscose'), ('linen', 'Linen')`);

    await client.query(`
      INSERT INTO collections (slug, name, description, status, published_at, position)
      SELECT 'synthetic-collection-' || lpad(n::text, 2, '0'),
             'Synthetic Collection ' || n,
             'Generated for load testing. Not real merchandise.',
             'published', timestamptz '2026-01-01T00:00:00Z', n
      FROM generate_series(1, 20) AS n`);

    await client.query(
      `INSERT INTO products
         (slug, name, description, product_type, status, published_at, construction, pile_height_mm, thickness_mm)
       SELECT 'synthetic-rug-' || lpad(n::text, 5, '0'),
              'Synthetic Rug ' || n,
              'Generated for load testing. Not real merchandise.',
              (CASE WHEN n % 7 = 0 THEN 'one_of_a_kind' ELSE 'standard' END)::product_type,
              (CASE WHEN n % 10 = 0 THEN 'draft' WHEN n % 50 = 7 THEN 'archived' ELSE 'published' END)::publication_status,
              timestamptz '2026-01-01T00:00:00Z' + n * interval '1 minute',
              (ARRAY['hand_knotted', 'hand_tufted', 'flat_weave', 'hand_loomed'])[1 + n % 4]::construction,
              5 + n % 12,
              8 + n % 10
       FROM generate_series(1, $1::int) AS n`,
      [productCount],
    );

    await client.query(`
      INSERT INTO product_variants
        (product_id, product_type, sku, status, sales_status, color_name, color_family,
         shape, width_mm, length_mm, price_paise, position)
      SELECT p.id, p.product_type,
             'SYN-' || lpad(p.n::text, 5, '0') || '-' || s.code,
             (CASE WHEN s.ord = 4 AND p.n % 5 = 0 THEN 'draft' ELSE 'published' END)::publication_status,
             (CASE WHEN p.n % 23 = 0 THEN 'paused' ELSE 'active' END)::sales_status,
             (ARRAY['Ivory', 'Slate', 'Moss', 'Clay'])[1 + p.n % 4],
             (ARRAY['ivory', 'grey', 'green', 'brown'])[1 + p.n % 4]::color_family,
             'rectangle', s.width_mm, s.length_mm,
             s.base_paise + (p.n % 100) * 50000,
             s.ord - 1
      FROM ${NUMBERED_PRODUCTS} AS p
      JOIN (VALUES (1, 'S', 1200, 1800, 4500000::bigint),
                   (2, 'M', 1600, 2300, 7800000::bigint),
                   (3, 'L', 2000, 3000, 12500000::bigint),
                   (4, 'XL', 2500, 3500, 18900000::bigint))
           AS s(ord, code, width_mm, length_mm, base_paise)
        ON p.product_type = 'standard' OR s.ord = 1`);

    await client.query(`
      INSERT INTO inventory_levels (variant_id, product_type, on_hand)
      SELECT id, product_type,
             CASE WHEN product_type = 'one_of_a_kind' THEN abs(hashtext(sku)) % 2
                  ELSE abs(hashtext(sku)) % 9 END
      FROM product_variants WHERE sku LIKE 'SYN-%'`);

    await client.query(`
      INSERT INTO product_media (product_id, media_type, storage_key, alt_text, width_px, height_px, position)
      SELECT p.id, 'image',
             'synthetic/' || p.slug || '/' || g || '.jpg',
             'Synthetic placeholder image ' || g || ' for ' || p.name,
             2400, 3000, g - 1
      FROM ${NUMBERED_PRODUCTS} AS p CROSS JOIN generate_series(1, 3) AS g`);

    await client.query(`
      INSERT INTO product_materials (product_id, material_id, percentage, position)
      SELECT p.id, m.id, CASE WHEN x.pos = 0 THEN 80 ELSE 20 END, x.pos
      FROM ${NUMBERED_PRODUCTS} AS p
      CROSS JOIN (VALUES (0), (1)) AS x(pos)
      JOIN (SELECT id, row_number() OVER (ORDER BY slug) - 1 AS idx FROM materials) AS m
        ON m.idx = (p.n + x.pos * 3) % 6`);

    await client.query(`
      INSERT INTO product_collections (product_id, collection_id, position)
      SELECT p.id, c.id, p.n
      FROM ${NUMBERED_PRODUCTS} AS p
      JOIN (SELECT id, substr(slug, 22)::int AS n FROM collections WHERE slug LIKE 'synthetic-collection-%') AS c
        ON c.n = 1 + p.n % 20 OR c.n = 1 + (p.n * 7 + 3) % 20`);

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }

  // Fresh statistics, as autovacuum would provide on a long-lived database.
  await client.query("ANALYZE");
}
