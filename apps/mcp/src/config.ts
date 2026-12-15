export class McpConfigurationError extends Error {}

export function readMcpConfig(env: NodeJS.ProcessEnv = process.env) {
  const raw = env.PH_MCP_API_BASE_URL ?? "http://127.0.0.1:3000";
  const url = URL.parse(raw);
  if (
    !url ||
    !/^https?:\/\/[^/?#@\\\s]+\/?$/i.test(raw) ||
    url.port === "0" ||
    (url.protocol === "http:" &&
      !/^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]+)?\/?$/i.test(raw))
  ) {
    throw new McpConfigurationError(
      "PH_MCP_API_BASE_URL must be an HTTPS origin or a local HTTP loopback origin.",
    );
  }
  return { origin: url.origin, apiKey: env.PH_MCP_API_KEY || undefined };
}

export type McpConfig = ReturnType<typeof readMcpConfig>;
