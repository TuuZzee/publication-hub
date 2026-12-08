import "reflect-metadata";
import type { INestApplication, Type } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ExpressAdapter } from "@nestjs/platform-express";
import type { ErrorRequestHandler, Express } from "express";
import { AppModule } from "./app.module.ts";
import { ConfigurationError, readListenConfig } from "./config.ts";
import { DatabaseConnectionError } from "./database/connection.ts";
import { readSessionConfig } from "./session/config.ts";
import { sendSessionError } from "./session/protection.ts";
import { SessionService } from "./session/session.service.ts";

export async function createApi(url?: URL, env = process.env, fixtureController?: Type) {
  const sessionConfig = readSessionConfig(Boolean(url), env);
  const adapter = new ExpressAdapter();
  const app = await NestFactory.create(
    AppModule.register(url, sessionConfig, fixtureController),
    adapter,
    {
      abortOnError: false,
      bodyParser: !fixtureController,
      logger: ["error", "warn"],
    },
  );
  app.setGlobalPrefix("api");
  const express = adapter.getInstance<Express>();
  app.get<SessionService | null>(SessionService)?.attach(express);
  if (fixtureController) {
    adapter.registerParserMiddleware();
    const rejectMalformedBody: ErrorRequestHandler = (_error, _request, response, _next) => {
      sendSessionError(response, "VALIDATION_FAILED");
    };
    express.use("/api/session-fixture", rejectMalformedBody);
  }
  return app;
}

export async function startApi(
  resolveUrl: () => URL | undefined | Promise<URL>,
  fixtureController?: Type,
) {
  let app: INestApplication | undefined;
  try {
    const { host, port } = readListenConfig();
    app = await createApi(await resolveUrl(), process.env, fixtureController);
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
}
