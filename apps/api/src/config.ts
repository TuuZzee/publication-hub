import { isIP } from "node:net";
import type { LogLevel } from "@nestjs/common";

export class ConfigurationError extends Error {}

export function readListenConfig(env: NodeJS.ProcessEnv = process.env) {
  const host = env.HOST ?? "127.0.0.1";
  const port = env.PORT ?? "4000";
  const isHostname =
    host.length <= 253 &&
    host.split(".").every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label));

  if (!isIP(host) && !isHostname) {
    throw new ConfigurationError("HOST must be an IP address or DNS hostname.");
  }
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    throw new ConfigurationError("PORT must be an integer from 1 to 65535.");
  }

  return { host, port: Number(port) };
}

const logLevels = {
  error: ["error"],
  warn: ["error", "warn"],
  info: ["error", "warn", "log"],
  debug: ["error", "warn", "log", "debug"],
} satisfies Record<string, LogLevel[]>;

export function readLogLevels(env: NodeJS.ProcessEnv = process.env): LogLevel[] {
  const level =
    env.LOG_LEVEL ?? (env.NODE_ENV === "production" || env.NODE_ENV === "test" ? "warn" : "info");
  if (!Object.hasOwn(logLevels, level)) {
    throw new ConfigurationError("LOG_LEVEL must be error, warn, info, or debug.");
  }
  return logLevels[level as keyof typeof logLevels];
}

export function readApiDocsEnabled(env: NodeJS.ProcessEnv = process.env) {
  const value = env.ENABLE_API_DOCS ?? "false";
  if (value !== "true" && value !== "false") {
    throw new ConfigurationError("ENABLE_API_DOCS must be true or false.");
  }
  if (value === "true" && env.NODE_ENV === "production") {
    throw new ConfigurationError("ENABLE_API_DOCS must be false in production.");
  }
  return value === "true";
}
