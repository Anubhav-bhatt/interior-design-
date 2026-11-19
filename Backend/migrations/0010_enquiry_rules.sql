-- Custom migration: Drizzle does not model triggers or grants, so this file is written by hand.

CREATE TRIGGER "enquiries_set_updated_at" BEFORE UPDATE ON "enquiries" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();
--> statement-breakpoint
-- The API's runtime role may store an enquiry and do nothing else with it:
-- no SELECT (so it cannot list who wrote), no UPDATE, no DELETE. Enquiries
-- are read by the studio with the migration role or a future admin module.
-- Rate limits use auth_throttles, which the role can already use (0006).
GRANT INSERT ("name", "email", "project_type", "location", "timeline", "message", "consented_at") ON TABLE "enquiries" TO "carpet_commerce_runtime";
