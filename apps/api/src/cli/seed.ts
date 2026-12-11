import { Logger } from "@nestjs/common";
import { ConfigurationError } from "../config.ts";
import { connectDatabase, DatabaseConnectionError } from "../database/connection.ts";
import { DatabaseService } from "../database/database.module.ts";
import { confirmLocalDevelopmentDatabase } from "../database/local-development.ts";
import { createLogger } from "../observability/logger.ts";
import { PostsRepository } from "../posts/posts.repository.ts";
import { PostsService } from "../posts/posts.service.ts";
import { readSeedDatabase, seedSamplePosts } from "./seed-data.ts";

try {
  Logger.overrideLogger(createLogger());
  const connection = await connectDatabase(readSeedDatabase());
  try {
    await confirmLocalDevelopmentDatabase(connection.pool);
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
