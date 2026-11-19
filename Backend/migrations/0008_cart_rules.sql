-- Custom migration: Drizzle does not model triggers or grants, so this file is written by hand.

CREATE TRIGGER "carts_set_updated_at" BEFORE UPDATE ON "carts" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();
--> statement-breakpoint
CREATE TRIGGER "cart_items_set_updated_at" BEFORE UPDATE ON "cart_items" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();
--> statement-breakpoint
-- The API's runtime role may create, read, change and delete carts and their
-- items, and change only the columns the cart logic changes. It still cannot
-- touch inventory: adding to a cart never reserves stock.
GRANT SELECT, INSERT, DELETE ON TABLE "carts" TO "carpet_commerce_runtime";
--> statement-breakpoint
GRANT UPDATE ("expires_at") ON TABLE "carts" TO "carpet_commerce_runtime";
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON TABLE "cart_items" TO "carpet_commerce_runtime";
--> statement-breakpoint
GRANT UPDATE ("quantity", "unit_price_paise_at_add", "last_request_key") ON TABLE "cart_items" TO "carpet_commerce_runtime";
