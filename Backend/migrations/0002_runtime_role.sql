-- Custom migration: least-privilege access for the API process.
--
-- "carpet_commerce_runtime" is a group role that cannot log in. It holds exactly
-- the privileges the public API needs, so they are reviewed and versioned here.
-- The role the API actually connects with is created separately by
-- `npm run db:provision-runtime-role`, with a password that never enters version
-- control, and is made a member of this one.
--
-- The catalogue API only reads, so this grants SELECT and nothing else. Tables
-- are listed one by one on purpose: a future table is invisible to the API
-- until a migration grants it.
--
-- Roles belong to the whole PostgreSQL cluster, not to one database, so the
-- role may already exist (another database, or a concurrent migration elsewhere).
DO $$
BEGIN
	CREATE ROLE "carpet_commerce_runtime" NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
EXCEPTION
	WHEN duplicate_object OR unique_violation THEN NULL;
END;
$$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA "public" TO "carpet_commerce_runtime";
--> statement-breakpoint
GRANT SELECT ON TABLE
	"categories",
	"collections",
	"inventory_levels",
	"materials",
	"product_collections",
	"product_materials",
	"product_media",
	"product_variants",
	"products"
TO "carpet_commerce_runtime";
