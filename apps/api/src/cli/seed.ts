import { ConfigurationError } from "../config.ts";
import { readDatabaseUrl } from "../database/config.ts";
import { connectDatabase, DatabaseConnectionError } from "../database/connection.ts";
import { DatabaseService } from "../database/database.module.ts";
import { ApiError } from "../errors/api-error.ts";
import { PostsRepository } from "../posts/posts.repository.ts";
import { PostsService } from "../posts/posts.service.ts";

const samples = [
  {
    slug: "example-night-market-notes",
    title: "Notes from the fictional Lantern Market",
    summary: "A short dispatch from an imaginary neighborhood.",
    body: "# Night market notes\n\nPaper lanterns led the way to the book stall. The fictional market returns next Saturday.",
    publish: true,
  },
  {
    slug: "example-library-draft",
    title: "A library visit in progress",
    summary: "An unpublished outline for a fictional neighborhood library.",
    body: "# Library visit\n\nDraft outline for a story about the library's reading room.",
    publish: false,
  },
] as const;

function localDatabase() {
  const url = readDatabaseUrl();
  const { NODE_ENV, PUBLIC_BASE_URL, POSTGRES_PORT } = process.env;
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
      "Seeding requires the local Compose development database and role on the configured loopback port.",
    );
  }
  return url;
}

try {
  const connection = await connectDatabase(localDatabase());
  try {
    const {
      rows: [identity],
    } = await connection.pool.query<{ database: string; role: string }>(
      "SELECT current_database() AS database, current_user AS role",
    );
    if (identity?.database !== "publication_hub" || identity.role !== "publication_hub") {
      throw new ConfigurationError(
        "PostgreSQL did not confirm the local development database and role.",
      );
    }
    const service = new PostsService(new PostsRepository(new DatabaseService(connection)));
    for (const { publish, ...content } of samples) {
      try {
        const draft = await service.createDraft(content);
        if (publish) await service.publishDraft(draft.id, draft.updatedAt);
      } catch (error) {
        if (!(error instanceof ApiError) || error.code !== "SLUG_CONFLICT") throw error;
      }
    }
    console.info("Sample posts are ready. Existing slugs were preserved.");
  } finally {
    await connection.close();
  }
} catch (error) {
  console.error(
    error instanceof ConfigurationError || error instanceof DatabaseConnectionError
      ? error.message
      : "Seeding failed. Check local database access and apply the migrations first.",
  );
  process.exitCode = 1;
}
