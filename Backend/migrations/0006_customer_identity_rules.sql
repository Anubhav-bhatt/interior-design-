-- Custom migration: Drizzle does not model triggers or grants, so this file is written by hand.

-- updated_at for the identity tables that have it (see migration 0001).
CREATE TRIGGER "customers_set_updated_at" BEFORE UPDATE ON "customers" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();
--> statement-breakpoint
CREATE TRIGGER "customer_credentials_set_updated_at" BEFORE UPDATE ON "customer_credentials" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();
--> statement-breakpoint
CREATE TRIGGER "auth_throttles_set_updated_at" BEFORE UPDATE ON "auth_throttles" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();
--> statement-breakpoint
-- Account status transitions: active <-> disabled, either -> closed. Closed is final.
CREATE FUNCTION "customers_guard_status"() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
	IF OLD.status = 'closed' AND NEW.status IS DISTINCT FROM 'closed' THEN
		RAISE EXCEPTION 'A closed account cannot be reopened' USING ERRCODE = 'check_violation';
	END IF;
	RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "customers_guard_status" BEFORE UPDATE OF "status" ON "customers" FOR EACH ROW EXECUTE FUNCTION "customers_guard_status"();
--> statement-breakpoint
-- The API's runtime role (migration 0002) gets exactly what sign-in, sessions and
-- profiles need. Updates are limited to the columns the API changes; the catalogue
-- stays read-only, and the role still owns nothing and can create nothing.
GRANT SELECT, INSERT ON TABLE "customers" TO "carpet_commerce_runtime";
--> statement-breakpoint
GRANT UPDATE ("name", "email_verified_at") ON TABLE "customers" TO "carpet_commerce_runtime";
--> statement-breakpoint
GRANT SELECT, INSERT ON TABLE "customer_credentials" TO "carpet_commerce_runtime";
--> statement-breakpoint
GRANT UPDATE ("password_hash", "password_changed_at") ON TABLE "customer_credentials" TO "carpet_commerce_runtime";
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON TABLE "customer_sessions" TO "carpet_commerce_runtime";
--> statement-breakpoint
GRANT UPDATE ("last_seen_at", "revoked_at", "revoked_reason") ON TABLE "customer_sessions" TO "carpet_commerce_runtime";
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON TABLE "customer_tokens" TO "carpet_commerce_runtime";
--> statement-breakpoint
GRANT UPDATE ("used_at") ON TABLE "customer_tokens" TO "carpet_commerce_runtime";
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "auth_throttles" TO "carpet_commerce_runtime";
--> statement-breakpoint
-- Security events are append-only for the API: it can record them, not read or change them.
GRANT INSERT ON TABLE "customer_security_events" TO "carpet_commerce_runtime";
