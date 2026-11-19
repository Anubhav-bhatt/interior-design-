CREATE TYPE "public"."enquiry_contact_method" AS ENUM('email', 'phone');--> statement-breakpoint
CREATE TYPE "public"."enquiry_notification_kind" AS ENUM('studio_new_enquiry');--> statement-breakpoint
CREATE TYPE "public"."enquiry_notification_status" AS ENUM('pending', 'sent', 'failed');--> statement-breakpoint
CREATE TABLE "enquiry_notifications" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"enquiry_id" uuid NOT NULL,
	"kind" "enquiry_notification_kind" NOT NULL,
	"status" "enquiry_notification_status" DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"last_error" text,
	"sent_at" timestamp (3) with time zone,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "enquiry_notifications_enquiry_kind_unique" UNIQUE("enquiry_id","kind"),
	CONSTRAINT "enquiry_notifications_attempts_range" CHECK ("enquiry_notifications"."attempts" BETWEEN 0 AND 100),
	CONSTRAINT "enquiry_notifications_sent_complete" CHECK (("enquiry_notifications"."status" = 'sent') = ("enquiry_notifications"."sent_at" IS NOT NULL)),
	CONSTRAINT "enquiry_notifications_last_error_length" CHECK ("enquiry_notifications"."last_error" IS NULL OR char_length("enquiry_notifications"."last_error") <= 200)
);
--> statement-breakpoint
ALTER TABLE "enquiries" ADD COLUMN "submission_id" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "enquiries" ADD COLUMN "reference" text GENERATED ALWAYS AS ('E-' || upper(substr(replace(submission_id::text, '-', ''), 1, 10))) STORED NOT NULL;--> statement-breakpoint
ALTER TABLE "enquiries" ADD COLUMN "budget" text;--> statement-breakpoint
ALTER TABLE "enquiries" ADD COLUMN "preferred_contact" "enquiry_contact_method" DEFAULT 'email' NOT NULL;--> statement-breakpoint
ALTER TABLE "enquiries" ADD COLUMN "phone" text;--> statement-breakpoint
ALTER TABLE "enquiry_notifications" ADD CONSTRAINT "enquiry_notifications_enquiry_id_enquiries_id_fk" FOREIGN KEY ("enquiry_id") REFERENCES "public"."enquiries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "enquiry_notifications_due_idx" ON "enquiry_notifications" USING btree ("status","next_attempt_at");--> statement-breakpoint
CREATE INDEX "enquiries_reference_idx" ON "enquiries" USING btree ("reference");--> statement-breakpoint
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_submission_id_unique" UNIQUE("submission_id");--> statement-breakpoint
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_budget_length" CHECK ("enquiries"."budget" IS NULL OR char_length("enquiries"."budget") BETWEEN 1 AND 80);--> statement-breakpoint
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_phone_format" CHECK ("enquiries"."phone" IS NULL OR "enquiries"."phone" ~ '^\+?[0-9][0-9 ()-]{5,22}[0-9]$');--> statement-breakpoint
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_phone_when_preferred" CHECK ("enquiries"."preferred_contact" <> 'phone' OR "enquiries"."phone" IS NOT NULL);