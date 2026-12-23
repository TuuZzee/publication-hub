import { randomUUID } from "node:crypto";
import { createServer, request } from "node:http";
import { pipeline } from "node:stream/promises";
import { createIngress } from "./production.mjs";

const fields = [
  "authorization",
  "accept",
  "content-type",
  "origin",
  "mcp-protocol-version",
  "mcp-method",
  "mcp-name",
];
const metadata = "/.well-known/oauth-protected-resource/api/mcp";

// A separate listener exposes no Next pages, rewrites, admin routes or general REST proxy.
// The Next rewrite cannot enforce this allowlist or our stream and disconnect budgets.
export function createProbeIngress(env, port = 4190) {
  const issuer = env.PH_PROBE_ISSUER;
  const origin = env.PUBLIC_BASE_URL;
  const secret = env.WEB_PROXY_SECRET;
  const expires = Date.parse(env.PH_PROBE_UNTIL);
  if (
    env.NODE_ENV !== "test" ||
    !/^https:\/\/[a-z0-9-]+\.authkit\.app$/.test(issuer ?? "") ||
    !origin?.startsWith("https://") ||
    URL.parse(origin)?.origin !== origin ||
    !/^[A-Za-z0-9_-]{43,128}$/.test(secret ?? "") ||
    !(expires > Date.now() && expires <= Date.now() + 3600000)
  )
    throw new Error("Invalid isolated Web probe settings.");
  let active = 0;
  let reset = 0;
  let count = 0;
  return createIngress(
    async (req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Request-Id", randomUUID());
      const reject = (status) => {
        if (res.headersSent) return res.destroy();
        res.writeHead(status, { Connection: "close" }).end();
      };
      if (Date.now() >= expires) return reject(404);
      if (Date.now() >= reset) {
        count = 0;
        reset = Date.now() + 60000;
      }
      if (++count > 60 || active >= 4) {
        res.setHeader("Retry-After", "60");
        return reject(429);
      }
      if (
        fields.some((key) => req.headersDistinct[key]?.length > 1) ||
        Object.keys(req.headers).some((key) => key.startsWith("mcp-") && !fields.includes(key))
      )
        return reject(400);
      if (req.headers.origin !== undefined && req.headers.origin !== origin) return reject(403);
      if (req.url === metadata) {
        if (req.method !== "GET") {
          res.setHeader("Allow", "GET");
          return reject(405);
        }
        res.writeHead(200, { "Content-Type": "application/json" }).end(
          JSON.stringify({
            resource: origin + "/api/mcp",
            authorization_servers: [issuer],
            scopes_supported: ["posts:read", "posts:draft:create"],
            bearer_methods_supported: ["header"],
          }),
        );
        return;
      }
      if (req.method !== "POST") {
        res.setHeader("Allow", "POST");
        return reject(405);
      }
      if (req.headers["content-encoding"]) return reject(415);
      if (Number(req.headers["content-length"]) > 640 * 1024) return reject(413);
      active++;
      const headers = { "x-ph-web-proxy": secret };
      for (const field of fields)
        if (req.headers[field] !== undefined) headers[field] = req.headers[field];
      const upstream = request({
        hostname: "127.0.0.1",
        port,
        path: "/api/mcp",
        method: "POST",
        headers,
        agent: false,
      });
      const timer = setTimeout(() => {
        reject(504);
        upstream.destroy();
      }, 10000);
      res.once("close", () => {
        active--;
        clearTimeout(timer);
        upstream.destroy();
      });
      upstream.on("error", () => {
        if (!res.writableEnded) reject(502);
      });
      upstream.on("response", async (reply) => {
        if (res.destroyed || res.headersSent) {
          reply.destroy();
          return;
        }
        if (reply.statusCode >= 300 && reply.statusCode < 400) {
          reply.destroy();
          return reject(502);
        }
        for (const name of [
          "content-type",
          "www-authenticate",
          "retry-after",
          "x-request-id",
          "allow",
        ]) {
          if (reply.headers[name]) res.setHeader(name, reply.headers[name]);
        }
        res.writeHead(reply.statusCode);
        res.flushHeaders();
        try {
          await pipeline(reply, res);
        } catch {
          res.destroy();
        }
      });
      let bytes = 0;
      req.on("data", (chunk) => {
        bytes += chunk.length;
        if (bytes > 640 * 1024) {
          req.unpipe(upstream);
          reject(413);
          upstream.destroy();
        }
      });
      req.on("error", () => upstream.destroy());
      req.pipe(upstream);
    },
    secret,
    Date.now,
    true,
  );
}

if (import.meta.main) {
  createServer(createProbeIngress(process.env)).listen(3190, "127.0.0.1");
}
