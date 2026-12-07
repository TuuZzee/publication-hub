import { ConfigurationError } from "../config.ts";

const TEST_DATABASE_NAME = "publication_hub_test";

function parseDatabaseUrl(raw: string, variable: string): URL {
  try {
    const url = new URL(raw);
    if (
      (url.protocol === "postgres:" || url.protocol === "postgresql:") &&
      url.hostname &&
      url.pathname.length > 1 &&
      !url.hash
    ) {
      return url;
    }
  } catch {
    // URL parser errors may contain the original connection string.
  }
  throw new ConfigurationError(`${variable} must be a PostgreSQL URL with a host and database.`);
}

export function readDatabaseUrl(env: NodeJS.ProcessEnv = process.env): URL | undefined {
  return env.DATABASE_URL ? parseDatabaseUrl(env.DATABASE_URL, "DATABASE_URL") : undefined;
}

export function requireTestDatabaseUrl(env: NodeJS.ProcessEnv = process.env): URL {
  if (!env.TEST_DATABASE_URL) {
    throw new ConfigurationError(
      "TEST_DATABASE_URL is required for database tests and test migrations.",
    );
  }

  const url = parseDatabaseUrl(env.TEST_DATABASE_URL, "TEST_DATABASE_URL");
  const developmentUrl = readDatabaseUrl(env);
  if (
    developmentUrl &&
    (developmentUrl.pathname === url.pathname ||
      (developmentUrl.port || "5432") === (url.port || "5432"))
  ) {
    throw new ConfigurationError(
      "TEST_DATABASE_URL must use a database and port distinct from DATABASE_URL.",
    );
  }

  if (
    url.hostname !== "127.0.0.1" ||
    Number(url.port) < 1 ||
    url.username !== TEST_DATABASE_NAME ||
    !url.password ||
    url.pathname !== `/${TEST_DATABASE_NAME}` ||
    url.search
  ) {
    throw new ConfigurationError(
      "TEST_DATABASE_URL must use the publication_hub_test database and role on 127.0.0.1 with an explicit port, password and no query parameters.",
    );
  }

  return url;
}

export { TEST_DATABASE_NAME };
