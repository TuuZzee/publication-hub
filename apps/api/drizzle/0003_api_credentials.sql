CREATE TABLE "api_credentials" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key_hash" varchar(64) NOT NULL,
	"scope" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "api_credentials_key_hash_unique" UNIQUE("key_hash"),
	CONSTRAINT "api_credentials_key_hash_format" CHECK ("api_credentials"."key_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "api_credentials_scope" CHECK ("api_credentials"."scope" = 'posts:draft:create'),
	CONSTRAINT "api_credentials_expiration" CHECK ("api_credentials"."expires_at" > "api_credentials"."created_at"),
	CONSTRAINT "api_credentials_revocation" CHECK ("api_credentials"."revoked_at" >= "api_credentials"."created_at")
);
