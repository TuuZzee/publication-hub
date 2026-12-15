import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  json,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { draftCreationScope } from "../integrations/draft-scope.ts";

// Matches connect-pg-simple's store layout. The application owns this migration.
export const userSessions = pgTable(
  "user_sessions",
  {
    sid: varchar().primaryKey(),
    sess: json().notNull(),
    expire: timestamp({ precision: 6 }).notNull(),
  },
  (table) => [index("user_sessions_expire_idx").on(table.expire)],
);

export const postStatus = pgEnum("post_status", ["draft", "published"]);

export const posts = pgTable(
  "posts",
  {
    id: uuid().defaultRandom().primaryKey(),
    title: varchar({ length: 160 }).notNull(),
    slug: varchar({ length: 80 }).notNull().unique("posts_slug_unique"),
    summary: varchar({ length: 300 }),
    body: text().notNull(),
    status: postStatus().notNull().default("draft"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
  },
  (table) => [
    check("posts_title_nonblank", sql`${table.title} ~ '[^[:space:]]'`),
    check("posts_body_nonblank", sql`${table.body} ~ '[^[:space:]]'`),
    check("posts_slug_format", sql`${table.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`),
    check(
      "posts_publication_state",
      sql`(${table.status} = 'published') = (${table.publishedAt} IS NOT NULL)`,
    ),
    index("posts_published_order_idx")
      .on(table.publishedAt.desc().nullsFirst(), table.id.desc().nullsFirst())
      .where(sql`${table.status} = 'published'`),
  ],
);

export const adminUsers = pgTable(
  "admin_users",
  {
    id: uuid().defaultRandom().primaryKey(),
    email: varchar({ length: 254 }).notNull().unique("admin_users_email_unique"),
    passwordHash: text("password_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "admin_users_email_normalized",
      sql`${table.email} = lower(${table.email}) AND ${table.email} ~ '^[^[:space:]@]+@[^[:space:]@]+$'`,
    ),
    check("admin_users_password_hash_nonblank", sql`${table.passwordHash} ~ '[^[:space:]]'`),
  ],
);

export const apiCredentials = pgTable(
  "api_credentials",
  {
    id: uuid().defaultRandom().primaryKey(),
    keyHash: varchar("key_hash", { length: 64 })
      .notNull()
      .unique("api_credentials_key_hash_unique"),
    scope: text().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    name: varchar({ length: 80 }),
    draftWindowStartedAt: timestamp("draft_window_started_at", { withTimezone: true }),
    draftAttempts: integer("draft_attempts").notNull().default(0),
  },
  (table) => [
    check("api_credentials_key_hash_format", sql`${table.keyHash} ~ '^[0-9a-f]{64}$'`),
    check("api_credentials_scope", sql`${table.scope} = '${sql.raw(draftCreationScope)}'`),
    check("api_credentials_expiration", sql`${table.expiresAt} > ${table.createdAt}`),
    check("api_credentials_revocation", sql`${table.revokedAt} >= ${table.createdAt}`),
    check("api_credentials_name_nonblank", sql`${table.name} ~ '[^[:space:]]'`),
    check(
      "api_credentials_attempt_window",
      sql`${table.draftAttempts} >= 0 AND ((${table.draftAttempts} = 0) = (${table.draftWindowStartedAt} IS NULL))`,
    ),
  ],
);
