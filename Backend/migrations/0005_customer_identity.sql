CREATE TYPE "public"."customer_status" AS ENUM('active', 'disabled', 'closed');--> statement-breakpoint
CREATE TYPE "public"."customer_token_purpose" AS ENUM('email_verification', 'password_reset');--> statement-breakpoint
CREATE TYPE "public"."security_event_type" AS ENUM('registered', 'signed_in', 'sign_in_failed', 'sign_in_throttled', 'signed_out', 'signed_out_elsewhere', 'password_changed', 'password_reset_requested', 'password_reset_completed', 'email_verification_sent', 'email_verified', 'profile_updated');--> statement-breakpoint
CREATE TYPE "public"."session_end_reason" AS ENUM('signed_out', 'signed_out_elsewhere', 'rotated', 'password_changed', 'password_reset', 'session_limit');--> statement-breakpoint
CREATE TABLE "auth_throttles" (
	"key" text PRIMARY KEY NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"window_started_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"blocked_until" timestamp (3) with time zone,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "auth_throttles_key_length" CHECK (char_length("auth_throttles"."key") BETWEEN 1 AND 200),
	CONSTRAINT "auth_throttles_attempts_nonnegative" CHECK ("auth_throttles"."attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "customer_credentials" (
	"customer_id" uuid PRIMARY KEY NOT NULL,
	"password_hash" text NOT NULL,
	"password_changed_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_credentials_argon2id" CHECK ("customer_credentials"."password_hash" LIKE '$argon2id$%' AND char_length("customer_credentials"."password_hash") <= 256)
);
--> statement-breakpoint
CREATE TABLE "customer_security_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"customer_id" uuid,
	"type" "security_event_type" NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "customer_security_events_details_object" CHECK (jsonb_typeof("customer_security_events"."details") = 'object' AND pg_column_size("customer_security_events"."details") <= 2048)
);
--> statement-breakpoint
CREATE TABLE "customer_sessions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"customer_id" uuid NOT NULL,
	"token_hash" char(64) NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp (3) with time zone NOT NULL,
	"revoked_at" timestamp (3) with time zone,
	"revoked_reason" "session_end_reason",
	CONSTRAINT "customer_sessions_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "customer_sessions_token_hash_format" CHECK ("customer_sessions"."token_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "customer_sessions_expiry_after_start" CHECK ("customer_sessions"."expires_at" > "customer_sessions"."created_at"),
	CONSTRAINT "customer_sessions_revocation_complete" CHECK (("customer_sessions"."revoked_at" IS NULL) = ("customer_sessions"."revoked_reason" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "customer_tokens" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"customer_id" uuid NOT NULL,
	"purpose" "customer_token_purpose" NOT NULL,
	"token_hash" char(64) NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp (3) with time zone NOT NULL,
	"used_at" timestamp (3) with time zone,
	CONSTRAINT "customer_tokens_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "customer_tokens_token_hash_format" CHECK ("customer_tokens"."token_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "customer_tokens_expiry_after_issue" CHECK ("customer_tokens"."expires_at" > "customer_tokens"."created_at")
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"email" text NOT NULL,
	"status" "customer_status" DEFAULT 'active' NOT NULL,
	"name" text,
	"email_verified_at" timestamp (3) with time zone,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customers_email_unique" UNIQUE("email"),
	CONSTRAINT "customers_email_normalised" CHECK ("customers"."email" = lower(btrim("customers"."email")) AND char_length("customers"."email") BETWEEN 3 AND 254 AND strpos("customers"."email", '@') > 1),
	CONSTRAINT "customers_name_length" CHECK ("customers"."name" IS NULL OR char_length("customers"."name") BETWEEN 1 AND 80),
	CONSTRAINT "customers_updated_not_before_created" CHECK ("customers"."updated_at" >= "customers"."created_at")
);
--> statement-breakpoint
ALTER TABLE "customer_credentials" ADD CONSTRAINT "customer_credentials_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_security_events" ADD CONSTRAINT "customer_security_events_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_sessions" ADD CONSTRAINT "customer_sessions_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_tokens" ADD CONSTRAINT "customer_tokens_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "customer_security_events_customer_idx" ON "customer_security_events" USING btree ("customer_id","created_at");--> statement-breakpoint
CREATE INDEX "customer_sessions_customer_idx" ON "customer_sessions" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "customer_sessions_expires_idx" ON "customer_sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "customer_tokens_customer_purpose_idx" ON "customer_tokens" USING btree ("customer_id","purpose");