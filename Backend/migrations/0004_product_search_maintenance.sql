-- Custom migration: Drizzle does not model functions or triggers, so this file is written by hand.
--
-- Keeps `product_search` (migration 0003) equal to what its products say, at the
-- database level, whoever writes the catalogue and however.
--
-- * `product_search_document(id)` defines the document. It contains only text a
--   customer may already see on the storefront: the product's name, description,
--   materials, construction and category path, the names of the published
--   collections it belongs to, and the SKUs, colours and shapes of its published
--   variants. Drafts and unpublished collections never contribute words.
-- * Statement-level triggers on each contributing table refresh the documents of
--   the products a statement touched, once per statement, so a bulk import of
--   10,000 rows refreshes each product once rather than 10,000 times.
-- * Nothing here changes any catalogue row. Prices, stock and history are untouched.
--
-- Every word is indexed twice: stemmed ('english', so "rugs" finds "rug" and
-- "knotted" finds "knot") and as written ('simple', so a prefix such as "jut" finds
-- "jute" while the customer is still typing).

CREATE FUNCTION "product_search_weighted"(content text, weight "char") RETURNS tsvector
LANGUAGE sql IMMUTABLE PARALLEL SAFE
SET search_path = pg_catalog
AS $$
	SELECT setweight(
		to_tsvector('pg_catalog.english', coalesce(content, '')) ||
		to_tsvector('pg_catalog.simple', coalesce(content, '')),
		weight
	);
$$;
--> statement-breakpoint
CREATE FUNCTION "product_search_refresh"(product_ids uuid[]) RETURNS void
LANGUAGE sql VOLATILE
SET search_path = pg_catalog, public
AS $$
	INSERT INTO public.product_search AS existing (product_id, document, refreshed_at)
	SELECT
		p.id,
		product_search_weighted(p.name, 'A') ||
		product_search_weighted(
			(SELECT string_agg(v.sku, ' ') FROM public.product_variants v
			 WHERE v.product_id = p.id AND v.status = 'published'),
			'A') ||
		product_search_weighted(
			concat_ws(' ',
				(SELECT string_agg(m.name, ' ')
				 FROM public.product_materials pm JOIN public.materials m ON m.id = pm.material_id
				 WHERE pm.product_id = p.id),
				replace(p.construction::text, '_', ' '),
				CASE WHEN p.construction = 'hand_woven' THEN 'handwoven' END,
				(WITH RECURSIVE path (id, parent_id, name, depth) AS (
					SELECT c.id, c.parent_id, c.name, 0 FROM public.categories c WHERE c.id = p.category_id
					UNION ALL
					SELECT c.id, c.parent_id, c.name, path.depth + 1
					FROM public.categories c JOIN path ON c.id = path.parent_id
					WHERE path.depth < 16
				 ) SELECT string_agg(name, ' ') FROM path),
				(SELECT string_agg(c.name, ' ')
				 FROM public.product_collections pc JOIN public.collections c ON c.id = pc.collection_id
				 WHERE pc.product_id = p.id AND c.status = 'published')
			),
			'B') ||
		product_search_weighted(
			(SELECT string_agg(DISTINCT concat_ws(' ', v.color_name, v.color_family::text, v.shape::text), ' ')
			 FROM public.product_variants v
			 WHERE v.product_id = p.id AND v.status = 'published'),
			'C') ||
		product_search_weighted(p.description, 'D'),
		now()
	FROM public.products p
	WHERE p.id = ANY (product_ids)
	ON CONFLICT (product_id) DO UPDATE
		SET document = excluded.document, refreshed_at = excluded.refreshed_at
		WHERE existing.document IS DISTINCT FROM excluded.document;
$$;
--> statement-breakpoint
-- products: a new or changed product. Deleted products lose their document by
-- the foreign key's ON DELETE CASCADE.
CREATE FUNCTION "product_search_on_products"() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
	PERFORM product_search_refresh(ARRAY(SELECT id FROM new_rows));
	RETURN NULL;
END;
$$;
--> statement-breakpoint
-- product_variants, product_materials, product_collections: rows that carry a product_id.
CREATE FUNCTION "product_search_on_product_rows"() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
	IF TG_OP = 'INSERT' THEN
		PERFORM product_search_refresh(ARRAY(SELECT DISTINCT product_id FROM new_rows));
	ELSIF TG_OP = 'DELETE' THEN
		PERFORM product_search_refresh(ARRAY(SELECT DISTINCT product_id FROM old_rows));
	ELSE
		PERFORM product_search_refresh(ARRAY(
			SELECT product_id FROM new_rows UNION SELECT product_id FROM old_rows));
	END IF;
	RETURN NULL;
END;
$$;
--> statement-breakpoint
-- materials: a renamed fibre changes every product made of it.
CREATE FUNCTION "product_search_on_materials"() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
	PERFORM product_search_refresh(ARRAY(
		SELECT DISTINCT pm.product_id FROM product_materials pm JOIN new_rows n ON n.id = pm.material_id));
	RETURN NULL;
END;
$$;
--> statement-breakpoint
-- collections: a renamed, published or unpublished collection changes its members.
-- A deleted collection removes its links, which the product_collections triggers see.
CREATE FUNCTION "product_search_on_collections"() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
	PERFORM product_search_refresh(ARRAY(
		SELECT DISTINCT pc.product_id FROM product_collections pc JOIN new_rows n ON n.id = pc.collection_id));
	RETURN NULL;
END;
$$;
--> statement-breakpoint
-- categories: a renamed or moved category changes the path of every product beneath it.
CREATE FUNCTION "product_search_on_categories"() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
	PERFORM product_search_refresh(ARRAY(
		WITH RECURSIVE subtree (id) AS (
			SELECT id FROM new_rows
			UNION
			SELECT c.id FROM categories c JOIN subtree ON c.parent_id = subtree.id
		)
		SELECT p.id FROM products p WHERE p.category_id IN (SELECT id FROM subtree)));
	RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "product_search_products_insert" AFTER INSERT ON "products"
	REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "product_search_on_products"();
--> statement-breakpoint
CREATE TRIGGER "product_search_products_update" AFTER UPDATE ON "products"
	REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "product_search_on_products"();
--> statement-breakpoint
CREATE TRIGGER "product_search_product_variants_insert" AFTER INSERT ON "product_variants"
	REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "product_search_on_product_rows"();
--> statement-breakpoint
CREATE TRIGGER "product_search_product_variants_update" AFTER UPDATE ON "product_variants"
	REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "product_search_on_product_rows"();
--> statement-breakpoint
CREATE TRIGGER "product_search_product_variants_delete" AFTER DELETE ON "product_variants"
	REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "product_search_on_product_rows"();
--> statement-breakpoint
CREATE TRIGGER "product_search_product_materials_insert" AFTER INSERT ON "product_materials"
	REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "product_search_on_product_rows"();
--> statement-breakpoint
CREATE TRIGGER "product_search_product_materials_update" AFTER UPDATE ON "product_materials"
	REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "product_search_on_product_rows"();
--> statement-breakpoint
CREATE TRIGGER "product_search_product_materials_delete" AFTER DELETE ON "product_materials"
	REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "product_search_on_product_rows"();
--> statement-breakpoint
CREATE TRIGGER "product_search_product_collections_insert" AFTER INSERT ON "product_collections"
	REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "product_search_on_product_rows"();
--> statement-breakpoint
CREATE TRIGGER "product_search_product_collections_update" AFTER UPDATE ON "product_collections"
	REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "product_search_on_product_rows"();
--> statement-breakpoint
CREATE TRIGGER "product_search_product_collections_delete" AFTER DELETE ON "product_collections"
	REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "product_search_on_product_rows"();
--> statement-breakpoint
CREATE TRIGGER "product_search_materials_update" AFTER UPDATE ON "materials"
	REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "product_search_on_materials"();
--> statement-breakpoint
CREATE TRIGGER "product_search_collections_update" AFTER UPDATE ON "collections"
	REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "product_search_on_collections"();
--> statement-breakpoint
CREATE TRIGGER "product_search_categories_update" AFTER UPDATE ON "categories"
	REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "product_search_on_categories"();
--> statement-breakpoint
-- Only roles that write the catalogue (the schema owner) run these; nobody calls them directly.
REVOKE ALL ON FUNCTION "product_search_refresh"(uuid[]) FROM PUBLIC;
--> statement-breakpoint
-- Documents for the products that already exist.
SELECT "product_search_refresh"(ARRAY(SELECT id FROM "products"));
--> statement-breakpoint
-- The API reads documents; like every other table, it may do nothing else with them.
GRANT SELECT ON TABLE "product_search" TO "carpet_commerce_runtime";
