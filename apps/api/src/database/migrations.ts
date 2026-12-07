import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { DatabaseConnection } from "./connection.ts";

const migrationsFolder = fileURLToPath(new URL("../../drizzle/", import.meta.url));

export async function applyMigrations(connection: DatabaseConnection): Promise<void> {
  try {
    const client = await connection.pool.connect();
    try {
      // Serialize journal initialization and migration execution on the same session.
      await client.query("SELECT pg_advisory_lock(hashtextextended($1, 0))", [
        "publication-hub:drizzle-migrations",
      ]);
      await migrate(drizzle(client), { migrationsFolder });
    } finally {
      // Closing the session releases its lock on success and on failure.
      client.release(true);
    }
  } catch {
    throw new Error("PostgreSQL migration failed. Check the migration files and database access.");
  }
}
