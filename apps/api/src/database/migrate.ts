import { ConfigurationError } from "../config.ts";
import { readDatabaseUrl } from "./config.ts";
import { connectDatabase, connectTestDatabase, DatabaseConnectionError } from "./connection.ts";
import { applyMigrations } from "./migrations.ts";

try {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== "--test")) {
    throw new ConfigurationError("Usage: migrate.ts [--test]");
  }

  let connection;
  if (args[0] === "--test") {
    connection = await connectTestDatabase();
  } else {
    const url = readDatabaseUrl();
    if (!url) {
      throw new ConfigurationError("DATABASE_URL is required for development migrations.");
    }
    connection = await connectDatabase(url);
  }

  try {
    await applyMigrations(connection);
    console.info("PostgreSQL migrations are up to date.");
  } finally {
    await connection.close();
  }
} catch (error) {
  const message =
    error instanceof ConfigurationError || error instanceof DatabaseConnectionError
      ? error.message
      : "PostgreSQL migration failed. Check the migration files and database access.";
  console.error(message);
  process.exitCode = 1;
}
