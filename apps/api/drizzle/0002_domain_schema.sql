CREATE TYPE "public"."post_status" AS ENUM('draft', 'published');
--> statement-breakpoint
CREATE TABLE "admin_users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" varchar(254) NOT NULL,
	"password_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admin_users_email_unique" UNIQUE("email"),
	CONSTRAINT "admin_users_email_normalized" CHECK ("admin_users"."email" = lower("admin_users"."email") AND "admin_users"."email" ~ '^[^[:space:]@]+@[^[:space:]@]+$'),
	CONSTRAINT "admin_users_password_hash_nonblank" CHECK ("admin_users"."password_hash" ~ '[^[:space:]]')
);
--> statement-breakpoint
CREATE TABLE "posts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" varchar(160) NOT NULL,
	"slug" varchar(80) NOT NULL,
	"summary" varchar(300),
	"body" text NOT NULL,
	"status" "post_status" DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone,
	CONSTRAINT "posts_slug_unique" UNIQUE("slug"),
	CONSTRAINT "posts_title_nonblank" CHECK ("posts"."title" ~ '[^[:space:]]'),
	CONSTRAINT "posts_body_nonblank" CHECK ("posts"."body" ~ '[^[:space:]]'),
	CONSTRAINT "posts_slug_format" CHECK ("posts"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
	CONSTRAINT "posts_publication_state" CHECK (("posts"."status" = 'published') = ("posts"."published_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX "posts_published_order_idx" ON "posts" USING btree ("published_at" DESC NULLS FIRST,"id" DESC NULLS FIRST) WHERE "posts"."status" = 'published';
