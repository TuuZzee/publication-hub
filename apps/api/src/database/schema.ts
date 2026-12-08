import { index, json, pgTable, timestamp, varchar } from "drizzle-orm/pg-core";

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
