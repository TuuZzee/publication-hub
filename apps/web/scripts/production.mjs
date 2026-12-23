import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import next from "next";

const directory = fileURLToPath(new URL("../", import.meta.url));

export function createIngress(handle, secret, clock = Date.now, isolatedProbe = false) {
  if (isolatedProbe && process.env.NODE_ENV === "production") throw new Error("Probe disabled.");
  const budgets = new Map([
    ["/api/auth/login", { limit: 30, start: 0, count: 0 }],
    ["/api/integrations/drafts", { limit: 60, start: 0, count: 0 }],
  ]);

  function reject(response, status, code, message) {
    const requestId = randomUUID();
    response.writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Request-Id": requestId,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      Connection: "close",
    });
    response.end(JSON.stringify({ error: { code, message, requestId } }));
  }

  return function ingress(request, response) {
    let path;
    try {
      path = decodeURIComponent(new URL(request.url, "http://localhost").pathname)
        .toLowerCase()
        .replace(/\/+$/, "");
    } catch {
      reject(response, 400, "REQUEST_REJECTED", "Request rejected");
      return;
    }

    const remote = path === "/api/mcp" || path === "/.well-known/oauth-protected-resource/api/mcp";
    if ((remote && !isolatedProbe) || (isolatedProbe && (!remote || request.url !== path))) {
      reject(response, 404, "NOT_FOUND", "Not found");
      return;
    }
    const headers = request.headersDistinct;
    const authorization = headers.authorization ?? [];
    if (authorization.length > 1 || authorization[0]?.includes(",")) {
      reject(response, 400, "REQUEST_REJECTED", "Ambiguous authorization");
      return;
    }

    // Railway health checks reach Web over HTTP and need no API connection.
    if (request.method === "GET" && path === "/health/live") {
      response.writeHead(200, { "Cache-Control": "no-store", "Content-Type": "application/json" });
      response.end('{"status":"ok"}');
      return;
    }

    const edgeProtocol = headers["x-forwarded-proto"];
    if (edgeProtocol?.length !== 1 || edgeProtocol[0] !== "https") {
      reject(response, 403, "FORBIDDEN", "HTTPS required");
      return;
    }

    const budget = request.method === "POST" ? budgets.get(path) : undefined;
    if (budget) {
      const now = clock();
      if (now >= budget.start + 60_000 || budget.count === 0) {
        budget.start = now;
        budget.count = 0;
      }
      if (budget.count >= budget.limit) {
        response.setHeader(
          "Retry-After",
          Math.max(1, Math.ceil((budget.start + 60_000 - now) / 1000)),
        );
        reject(response, 429, "RATE_LIMITED", "Too many requests");
        return;
      }
      budget.count++;
    }

    for (const name of Object.keys(request.headers)) {
      if (name === "forwarded" || name.startsWith("x-forwarded-") || name === "x-ph-web-proxy") {
        delete request.headers[name];
      }
    }
    if (path.startsWith("/api/")) {
      request.headers["x-ph-web-proxy"] = secret;
    }

    void handle(request, response).catch(() => {
      if (!response.headersSent) reject(response, 500, "INTERNAL_ERROR", "Internal error");
      else response.destroy();
    });
  };
}

export function rejectProbeSettings(env) {
  if (Object.keys(env).some((key) => key.startsWith("PH_PROBE_")))
    throw new Error("Invalid production Web configuration.");
}

async function start() {
  rejectProbeSettings(process.env);
  const secret = process.env.WEB_PROXY_SECRET ?? "";
  const api = URL.parse(process.env.API_INTERNAL_ORIGIN ?? "");
  const publicOrigin = URL.parse(process.env.PUBLIC_BASE_URL ?? "");
  const hostname = process.env.HOST ?? "::";
  const port = Number(process.env.PORT ?? "3000");
  const validOrigin = (url) =>
    url && !url.username && !url.password && url.href === url.origin + "/";
  if (
    !/^[A-Za-z0-9_-]{43,128}$/.test(secret) ||
    !validOrigin(api) ||
    !["http:", "https:"].includes(api.protocol) ||
    !validOrigin(publicOrigin) ||
    publicOrigin.protocol !== "https:" ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  ) {
    throw new Error("Invalid production Web configuration.");
  }

  const manifest = JSON.parse(
    await readFile(new URL("../.next/routes-manifest.json", import.meta.url)),
  );
  const rewrite = manifest.rewrites.afterFiles.find(({ source }) => source === "/api/:path*");
  if (rewrite?.destination !== api.origin + "/api/:path*") {
    throw new Error("API_INTERNAL_ORIGIN differs from the built rewrite. Rebuild the Web image.");
  }
  const app = next({ dev: false, dir: directory, hostname, port });
  const handle = app.getRequestHandler();
  await app.prepare();
  const server = createServer(createIngress(handle, secret));
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, hostname, resolve);
  });
  for (const signal of ["SIGTERM", "SIGINT"]) {
    process.once(signal, () => {
      server.close(() => {
        void app.close().catch(() => {
          process.exitCode = 1;
        });
      });
    });
  }
  console.info("Publishing Hub Web is listening.");
}

if (import.meta.main) {
  try {
    await start();
  } catch (error) {
    const guidance = [
      "Invalid production Web configuration.",
      "API_INTERNAL_ORIGIN differs from the built rewrite. Rebuild the Web image.",
    ];
    console.error(
      guidance.includes(error?.message) ? error.message : "Publishing Hub Web failed to start.",
    );
    process.exitCode = 1;
  }
}
