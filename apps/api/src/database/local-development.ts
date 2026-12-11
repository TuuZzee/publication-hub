import type { Pool } from "pg";
import { ConfigurationError } from "../config.ts";
import { readDatabaseUrl } from "./config.ts";

export function readLocalDevelopmentDatabase(operation: string, env = process.env) {
  const url = readDatabaseUrl(env);
  const { NODE_ENV, PUBLIC_BASE_URL, POSTGRES_PORT } = env;
  const publicOrigin = PUBLIC_BASE_URL && URL.parse(PUBLIC_BASE_URL);
  if (
    (NODE_ENV && NODE_ENV !== "development") ||
    (PUBLIC_BASE_URL &&
      (!publicOrigin ||
        publicOrigin.protocol !== "http:" ||
        !["127.0.0.1", "localhost", "[::1]"].includes(publicOrigin.hostname))) ||
    !url ||
    url.hostname !== "127.0.0.1" ||
    url.port !== (POSTGRES_PORT ?? "54329") ||
    url.pathname !== "/publication_hub" ||
    url.username !== "publication_hub" ||
    !url.password ||
    url.search
  ) {
    throw new ConfigurationError(
      `${operation} requires the local Compose development database and role on the configured loopback port.`,
    );
  }
  return url;
}

export async function confirmLocalDevelopmentDatabase(pool: Pool) {
  const {
    rows: [identity],
  } = await pool.query<{ database: string; role: string }>(
    "SELECT current_database() AS database, current_user AS role",
  );
  if (identity?.database !== "publication_hub" || identity.role !== "publication_hub") {
    throw new ConfigurationError(
      "PostgreSQL did not confirm the local development database and role.",
    );
  }
}
