import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ExpressAdapter } from "@nestjs/platform-express";
import { AppModule } from "./app.module.ts";
import { ConfigurationError, readListenConfig } from "./config.ts";
import { DatabaseConnectionError } from "./database/connection.ts";

let app: INestApplication | undefined;
try {
  const { host, port } = readListenConfig();
  app = await NestFactory.create(AppModule, new ExpressAdapter(), { abortOnError: false });
  app.setGlobalPrefix("api");
  app.enableShutdownHooks();
  await app.listen(port, host);
} catch (error) {
  const message =
    error instanceof ConfigurationError || error instanceof DatabaseConnectionError
      ? error.message
      : "API failed to start. Check the configured HOST and PORT.";
  console.error(message);
  process.exitCode = 1;
  try {
    await app?.close();
  } catch {
    console.error("API could not close cleanly after startup failed.");
  }
}
