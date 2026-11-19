-- Custom migration: Drizzle does not model triggers, so this file is written by hand.
--
-- Keeps `updated_at` correct at the database level. The value is the
-- transaction timestamp from PostgreSQL's clock, so it does not depend on
-- application code or on the clocks of application servers, and every row
-- changed in one transaction receives the same value.
--
-- Any future table with an `updated_at` column needs its own trigger.
CREATE FUNCTION "set_updated_at"() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
	IF NEW IS DISTINCT FROM OLD THEN
		NEW.updated_at := now();
	END IF;
	RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "categories_set_updated_at" BEFORE UPDATE ON "categories" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();
--> statement-breakpoint
CREATE TRIGGER "materials_set_updated_at" BEFORE UPDATE ON "materials" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();
--> statement-breakpoint
CREATE TRIGGER "products_set_updated_at" BEFORE UPDATE ON "products" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();
--> statement-breakpoint
CREATE TRIGGER "product_variants_set_updated_at" BEFORE UPDATE ON "product_variants" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();
--> statement-breakpoint
CREATE TRIGGER "product_media_set_updated_at" BEFORE UPDATE ON "product_media" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();
--> statement-breakpoint
CREATE TRIGGER "collections_set_updated_at" BEFORE UPDATE ON "collections" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();
--> statement-breakpoint
CREATE TRIGGER "inventory_levels_set_updated_at" BEFORE UPDATE ON "inventory_levels" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();
