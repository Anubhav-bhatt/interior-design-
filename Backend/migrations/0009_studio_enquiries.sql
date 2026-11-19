CREATE TYPE "public"."enquiry_project_type" AS ENUM('residential', 'hospitality', 'workplace', 'retail', 'other');--> statement-breakpoint
CREATE TYPE "public"."enquiry_status" AS ENUM('new', 'read', 'archived');--> statement-breakpoint
CREATE TYPE "public"."enquiry_timeline" AS ENUM('undecided', 'within_3_months', '3_to_6_months', '6_to_12_months', 'over_12_months');--> statement-breakpoint
CREATE TABLE "enquiries" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"project_type" "enquiry_project_type" NOT NULL,
	"location" text,
	"timeline" "enquiry_timeline",
	"message" text NOT NULL,
	"consented_at" timestamp (3) with time zone NOT NULL,
	"status" "enquiry_status" DEFAULT 'new' NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "enquiries_name_length" CHECK (char_length("enquiries"."name") BETWEEN 1 AND 120),
	CONSTRAINT "enquiries_email_format" CHECK (char_length("enquiries"."email") BETWEEN 3 AND 254 AND "enquiries"."email" ~ '^[^@[:space:]]+@[^@[:space:]]+$'),
	CONSTRAINT "enquiries_location_length" CHECK ("enquiries"."location" IS NULL OR char_length("enquiries"."location") BETWEEN 1 AND 120),
	CONSTRAINT "enquiries_message_length" CHECK (char_length("enquiries"."message") BETWEEN 20 AND 4000)
);
--> statement-breakpoint
CREATE INDEX "enquiries_status_created_idx" ON "enquiries" USING btree ("status","created_at");