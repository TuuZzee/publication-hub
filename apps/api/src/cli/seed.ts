import { Logger } from "@nestjs/common";
import { ConfigurationError } from "../config.ts";
import { connectDatabase, DatabaseConnectionError } from "../database/connection.ts";
import { DatabaseService } from "../database/database.module.ts";
import { createLogger } from "../observability/logger.ts";
import { PostsRepository } from "../posts/posts.repository.ts";
import { PostsService } from "../posts/posts.service.ts";
import { readSeedDatabase, seedSamplePosts } from "./seed-data.ts";

try {
  Logger.overrideLogger(createLogger());
  const connection = await connectDatabase(readSeedDatabase());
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
    await seedSamplePosts(service);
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
