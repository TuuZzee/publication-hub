import "reflect-metadata";
import { RequestMethod, type INestApplication, type Type } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ExpressAdapter } from "@nestjs/platform-express";
import type { Express } from "express";
import { AppModule } from "./app.module.ts";
import { ConfigurationError, readListenConfig, readApiDocsEnabled } from "./config.ts";
import { DatabaseConnectionError } from "./database/connection.ts";
import { readSessionConfig } from "./session/config.ts";
import { ApiExceptionFilter } from "./errors/api-exception.filter.ts";
import { assignRequestId } from "./errors/request-id.ts";
import { readinessPath } from "./health/readiness.controller.ts";
import { createLogger } from "./observability/logger.ts";
import { logRequest } from "./observability/request-logging.ts";
import { probeConfig, rejectProbeSettings } from "./mcp/probe.ts";
import { probeTransport } from "./mcp/transport.ts";
import { PostsService } from "./posts/posts.service.ts";
import { SessionService } from "./session/session.service.ts";

export async function createApi(
  url?: URL,
  env = process.env,
  fixtureController?: Type,
  isolatedProbe = false,
) {
  if (!isolatedProbe) rejectProbeSettings(env);
  const probe = isolatedProbe && url ? probeConfig(env, url) : undefined;
  const logger = createLogger(env);
  const docsEnabled = readApiDocsEnabled(env);
  const sessionConfig = readSessionConfig(Boolean(url), env);
  const adapter = new ExpressAdapter();
  const app = await NestFactory.create(
    AppModule.register(url, sessionConfig, fixtureController, docsEnabled),
    adapter,
    {
      abortOnError: false,
      logger,
    },
  );
  app.setGlobalPrefix("api", { exclude: [{ path: readinessPath, method: RequestMethod.GET }] });
  app.use(assignRequestId);
  app.use(logRequest);
  adapter.getInstance<Express>().disable("x-powered-by");
  app.useGlobalFilters(new ApiExceptionFilter());
  if (probe && sessionConfig?.webProxySecret) {
    app.use(probeTransport(probe, sessionConfig.webProxySecret, app.get(PostsService)));
  }
  app.get<SessionService | null>(SessionService)?.attach(adapter.getInstance<Express>());
  // 50,000 astral characters can take about 600 KB when escaped in JSON.
  adapter.useBodyParser("json", false, { limit: "640kb" });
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
