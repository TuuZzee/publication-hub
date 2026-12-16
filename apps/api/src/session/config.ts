import { isIP } from "node:net";
import { ConfigurationError } from "../config.ts";

export function readSessionConfig(databaseAvailable: boolean, env = process.env) {
  if (!databaseAvailable && !env.SESSION_SECRET && env.NODE_ENV !== "production") return undefined;
  if (!databaseAvailable) throw new ConfigurationError("DATABASE_URL is required for sessions.");

  const secret = env.SESSION_SECRET ?? "";
  if (!/^[A-Za-z0-9_-]{43,128}$/.test(secret)) {
    throw new ConfigurationError(
      "SESSION_SECRET must be a base64url secret generated from at least 32 random bytes.",
    );
  }

  const origin = URL.parse(env.PUBLIC_BASE_URL ?? "");
  const loopback = origin && ["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname);
  if (
    !origin ||
    origin.username ||
    origin.password ||
    origin.pathname !== "/" ||
    origin.search ||
    origin.hash ||
    (origin.protocol !== "https:" &&
      !(origin.protocol === "http:" && loopback && env.NODE_ENV !== "production"))
  ) {
    throw new ConfigurationError(
      "PUBLIC_BASE_URL must be an HTTPS origin or a local HTTP origin outside production.",
    );
  }

  const proxyIp = env.TRUSTED_PROXY_IP || undefined;
  if (proxyIp && (!isIP(proxyIp) || origin.protocol !== "https:")) {
    throw new ConfigurationError(
      "TRUSTED_PROXY_IP must be one literal IP address for an HTTPS public origin.",
    );
  }

  const webProxySecret = env.WEB_PROXY_SECRET;
  if (
    webProxySecret !== undefined &&
    (!/^[A-Za-z0-9_-]{43,128}$/.test(webProxySecret) ||
      webProxySecret === secret ||
      proxyIp ||
      origin.protocol !== "https:")
  ) {
    throw new ConfigurationError(
      "WEB_PROXY_SECRET must be a separate base64url secret for an HTTPS origin. Configure only one proxy trust mechanism.",
    );
  }

  const secure = origin.protocol === "https:";
  return {
    secret,
    origin: origin.origin,
    proxyIp,
    ...(webProxySecret && { webProxySecret }),
    cookieName: secure ? "__Host-ph.sid" : "ph.local.sid",
    cookie: {
      secure,
      httpOnly: true,
      sameSite: "lax" as const,
      path: "/",
      maxAge: 8 * 60 * 60 * 1000,
    },
  };
}

export type SessionConfig = NonNullable<ReturnType<typeof readSessionConfig>>;
