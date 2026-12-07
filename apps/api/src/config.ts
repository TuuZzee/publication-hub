import { isIP } from "node:net";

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
