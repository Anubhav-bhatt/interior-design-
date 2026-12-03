-- Custom migration: Drizzle does not model grants, so this file is written by hand.

-- The runtime role may write what a consultation request adds, and still
-- nothing else: no SELECT, UPDATE or DELETE on enquiries, and no privilege on
-- the outbox. Nothing here, or anywhere, can mark an appointment as confirmed.
GRANT INSERT ("request_type", "services", "property_size", "preferred_date", "preferred_time") ON TABLE "enquiries" TO "carpet_commerce_runtime";
