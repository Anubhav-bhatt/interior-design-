CREATE TYPE "public"."enquiry_property_size" AS ENUM('under_500', '500_to_1000', '1000_to_2000', '2000_to_4000', 'over_4000', 'not_sure');--> statement-breakpoint
CREATE TYPE "public"."enquiry_request_type" AS ENUM('project_enquiry', 'design_consultation', 'site_visit', 'studio_appointment', 'online_consultation');--> statement-breakpoint
CREATE TYPE "public"."enquiry_service" AS ENUM('residential_design', 'commercial_design', 'renovation', 'interior_architecture', 'space_planning', 'furniture_lighting_styling');--> statement-breakpoint
ALTER TABLE "enquiries" DROP CONSTRAINT "enquiries_message_length";--> statement-breakpoint
ALTER TABLE "enquiries" ALTER COLUMN "message" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "enquiries" ADD COLUMN "request_type" "enquiry_request_type" DEFAULT 'project_enquiry' NOT NULL;--> statement-breakpoint
ALTER TABLE "enquiries" ADD COLUMN "services" "enquiry_service"[] DEFAULT '{}'::enquiry_service[] NOT NULL;--> statement-breakpoint
ALTER TABLE "enquiries" ADD COLUMN "property_size" "enquiry_property_size";--> statement-breakpoint
ALTER TABLE "enquiries" ADD COLUMN "preferred_date" date;--> statement-breakpoint
ALTER TABLE "enquiries" ADD COLUMN "preferred_time" time(0);--> statement-breakpoint
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_message_when_enquiry" CHECK ("enquiries"."request_type" <> 'project_enquiry' OR coalesce(char_length("enquiries"."message"), 0) >= 20);--> statement-breakpoint
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_services_count" CHECK (cardinality("enquiries"."services") <= 6);--> statement-breakpoint
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_time_needs_date" CHECK ("enquiries"."preferred_time" IS NULL OR "enquiries"."preferred_date" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_message_length" CHECK ("enquiries"."message" IS NULL OR char_length("enquiries"."message") BETWEEN 1 AND 4000);