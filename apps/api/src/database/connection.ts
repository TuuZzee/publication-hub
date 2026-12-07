import { Logger } from "@nestjs/common";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { requireTestDatabaseUrl, TEST_DATABASE_NAME } from "./config.ts";
import * as schema from "./schema.ts";

export class DatabaseConnectionError extends Error {}

const logger = new Logger("PostgreSQL");

export async function connectDatabase(url: URL) {
  let pool: pg.Pool | undefined;
  try {
    const connectionPool = new pg.Pool({
      connectionString: url.href,
      connectionTimeoutMillis: 5_000,
    });
    pool = connectionPool;
    pool.on("error", () => logger.error("An idle PostgreSQL connection failed."));
    await pool.query("SELECT 1");

    return {
      pool: connectionPool,
      db: drizzle(connectionPool, { schema }),
      close: () => connectionPool.end(),
    };
  } catch {
    await pool?.end();
    throw new DatabaseConnectionError(
      "Could not connect to PostgreSQL. Check the configured URL and server readiness.",
    );
  }
}

export async function connectTestDatabase() {
  const url = requireTestDatabaseUrl();
  const connection = await connectDatabase(url);
  try {
    const result = await connection.pool.query<{ database: string; role: string }>(
      "SELECT current_database() AS database, current_user AS role",
    );
    if (
      result.rows[0]?.database === TEST_DATABASE_NAME &&
      result.rows[0].role === TEST_DATABASE_NAME
    ) {
      return { ...connection, url };
    }
  } catch {
    // Do not include driver diagnostics or connection settings in the error.
  }

  await connection.close();
  throw new DatabaseConnectionError(
    "PostgreSQL did not confirm the dedicated test database and role.",
  );
}

export type DatabaseConnection = Awaited<ReturnType<typeof connectDatabase>>;
