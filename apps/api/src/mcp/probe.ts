import { ConfigurationError } from "../config.ts";
import { requireTestDatabaseUrl } from "../database/config.ts";

export const endpoint = "/api/mcp";
export const discovery = "/.well-known/oauth-protected-resource" + endpoint;
export const readScope = "posts:read";
export const writeScope = "posts:draft:create";

export function rejectProbeSettings(env: NodeJS.ProcessEnv) {
  if (Object.keys(env).some((key) => key.startsWith("PH_PROBE_"))) {
    throw new ConfigurationError("Probe settings require the isolated MCP launcher.");
  }
}

export function probeConfig(env: NodeJS.ProcessEnv, url: URL) {
  const issuer = env.PH_PROBE_ISSUER;
  const origin = env.PUBLIC_BASE_URL;
  const client = env.PH_PROBE_CLIENT;
  const subject = env.PH_PROBE_SUBJECT;
  const consent = env.PH_PROBE_CONSENT;
  const capture = env.PH_PROBE_CONSENT_FILE;
  const mode = env.PH_PROBE_MODE;
  const expires = Date.parse(env.PH_PROBE_UNTIL ?? "");
  const db = requireTestDatabaseUrl(env);
  // The integration harness creates a private child database on this same test server.
  if (/^\/ph_test_[a-f0-9]{32}$/.test(url.pathname)) db.pathname = url.pathname;
  if (
    process.env.NODE_ENV === "production" ||
    env.NODE_ENV !== "test" ||
    env.HOST !== "127.0.0.1" ||
    env.DATABASE_URL ||
    !env.WEB_PROXY_SECRET ||
    db.href !== url.href ||
    db.search ||
    db.hash ||
    !issuer ||
    !/^https:\/\/[a-z0-9-]+\.authkit\.app$/.test(issuer) ||
    !origin ||
    !origin.startsWith("https://") ||
    URL.parse(origin)?.origin !== origin ||
    (mode === "identify"
      ? !capture?.startsWith("/") || consent !== undefined
      : !consent || capture !== undefined) ||
    !client ||
    !subject ||
    ![client, subject, consent ?? "pending"].every((v) => /^[!-~]{1,512}$/.test(v)) ||
    (mode !== "identify" && mode !== "read" && mode !== "manual" && mode !== "scheduled") ||
    !(expires > Date.now() && expires <= Date.now() + 3600000)
  )
    throw new ConfigurationError("Invalid isolated MCP probe settings.");
  return {
    issuer,
    origin,
    client,
    subject,
    consent,
    capture,
    mode,
    expires,
    resource: origin + endpoint,
  } as const;
}

export type Probe = ReturnType<typeof probeConfig>;
