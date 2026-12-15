ALTER TABLE "api_credentials" ADD COLUMN "name" varchar(80);--> statement-breakpoint
ALTER TABLE "api_credentials" ADD COLUMN "draft_window_started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "api_credentials" ADD COLUMN "draft_attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "api_credentials" ADD CONSTRAINT "api_credentials_name_nonblank" CHECK ("api_credentials"."name" ~ '[^[:space:]]');--> statement-breakpoint
ALTER TABLE "api_credentials" ADD CONSTRAINT "api_credentials_attempt_window" CHECK ("api_credentials"."draft_attempts" >= 0 AND (("api_credentials"."draft_attempts" = 0) = ("api_credentials"."draft_window_started_at" IS NULL)));