import { pipeline } from "node:stream/promises";
import { createMcpHandler } from "@modelcontextprotocol/server";
import type { Request, RequestHandler, Response } from "express";
import { requestIdFor } from "../errors/request-id.ts";
import type { PostsService } from "../posts/posts.service.ts";
import { hasVerifiedWebTls, verifyWebTls } from "../session/web-proxy.ts";
import { createVerifier } from "./authorization.ts";
import { discovery, endpoint, readScope, writeScope, type Probe } from "./probe.ts";
import { probeServer } from "./tools.ts";

const revision = "2026-07-28";
const bodyLimit = 640 * 1024;
const methods = new Set([
  "server/discover",
  "tools/list",
  "tools/call",
  "ping",
  "notifications/cancelled",
]);

function reject(res: Response, status: number) {
  if (res.headersSent) return res.destroy();
  res.set("Connection", "close").status(status).end();
}

async function readBody(req: Request) {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > bodyLimit) return undefined;
    chunks.push(chunk);
  }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
}

function bounded(value: unknown, depth = 0): boolean {
  if (!value || typeof value !== "object") return true;
  const children = Object.values(value);
  return depth < 16 && children.length <= 64 && children.every((item) => bounded(item, depth + 1));
}

export async function* limitResult(source: AsyncIterable<Uint8Array>) {
  let bytes = 0;
  for await (const chunk of source) {
    bytes += chunk.byteLength;
    if (bytes > 1024 * 1024) throw new Error("Result limit");
    yield chunk;
  }
}

// Mount before express-session and the general JSON parser. Never parse a second copy.
export function probeTransport(probe: Probe, secret: string, posts: PostsService): RequestHandler {
  const verify = createVerifier(probe);
  const proof = verifyWebTls(secret);
  let active = 0;
  let attempts = 0;
  let requests = 0;
  let reset = 0;

  async function exchange(req: Request, res: Response, signal: AbortSignal) {
    const h = req.headersDistinct;
    if (
      Object.entries(h).some(
        ([name, v]) =>
          (name.startsWith("mcp-") &&
            !["mcp-method", "mcp-name", "mcp-protocol-version"].includes(name)) ||
          (v &&
            v.length !== 1 &&
            [
              "authorization",
              "origin",
              "content-type",
              "accept",
              "mcp-method",
              "mcp-name",
              "mcp-protocol-version",
            ].includes(name)),
      )
    )
      return reject(res, 400);
    if (req.headers.origin !== undefined && req.headers.origin !== probe.origin)
      return reject(res, 403);
    if (req.method !== "POST") {
      res.set("Allow", "POST");
      return reject(res, 405);
    }
    if (req.headers.authorization?.includes(",")) return reject(res, 400);
    const access = await verify(req.headers.authorization);
    signal.throwIfAborted();
    const challenge = (status: number, scope: string) => {
      res.set(
        "WWW-Authenticate",
        `Bearer resource_metadata="${probe.origin}${discovery}", scope="${scope}"`,
      );
      reject(res, status);
    };
    if (typeof access === "number") return challenge(access, readScope);
    if (
      req.headers["content-encoding"] ||
      !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers["content-type"] ?? "")
    )
      return reject(res, 415);
    const accept = req.headers.accept?.split(",").map((type) => type.trim().toLowerCase());
    if (!accept?.includes("application/json") || !accept.includes("text/event-stream"))
      return reject(res, 406);
    let body;
    try {
      body = await readBody(req);
    } catch {
      return reject(res, 400);
    }
    if (body === undefined) return reject(res, 413);
    if (Date.now() >= access.expires) return challenge(401, readScope);
    if (!bounded(body) || body?.jsonrpc !== "2.0" || !methods.has(body.method))
      return reject(res, 400);
    const call = body.method === "tools/call";
    const name = call ? body.params?.name : undefined;
    if (
      req.headers["mcp-protocol-version"] !== revision ||
      body.params?._meta?.["io.modelcontextprotocol/protocolVersion"] !== revision ||
      req.headers["mcp-method"] !== body.method ||
      req.headers["mcp-name"] !== name
    ) {
      res
        .status(400)
        .json({ jsonrpc: "2.0", id: null, error: { code: -32020, message: "HeaderMismatch" } });
      return;
    }
    const args = body.params?.arguments;
    if (
      body.method === "notifications/cancelled"
        ? body.id !== undefined
        : typeof body.id !== "string" && !Number.isSafeInteger(body.id)
    )
      return reject(res, 400);
    if (call && args !== undefined && (!args || typeof args !== "object" || Array.isArray(args)))
      return reject(res, 400);
    if (call && !["list_posts", "get_post", "create_draft"].includes(name)) return reject(res, 403);
    res.locals.probe = { revision, operation: name ?? body.method };
    if (name === "create_draft") {
      if (!access.write) return challenge(403, writeScope);
      if (++attempts > 6) {
        res.set("Retry-After", String(Math.max(1, Math.ceil((probe.expires - Date.now()) / 1000))));
        return reject(res, 429);
      }
    }
    signal.throwIfAborted();
    if (Date.now() >= probe.expires) return reject(res, 403);
    const headers = new Headers();
    for (const key of [
      "content-type",
      "accept",
      "mcp-method",
      "mcp-name",
      "mcp-protocol-version",
    ]) {
      const value = req.headers[key];
      if (typeof value === "string") headers.set(key, value);
    }
    const handler = createMcpHandler(
      () => probeServer(posts, probe, access.write, requestIdFor(res), signal),
      {
        legacy: "reject",
        logger: {},
        responseMode: call ? "sse" : "json",
        maxSubscriptions: 0,
      },
    );
    try {
      const response = await handler.fetch(
        new Request(probe.resource, { method: "POST", signal, headers }),
        { parsedBody: body },
      );
      if (!response.ok) return reject(res, response.status);
      res.status(response.status);
      const type = response.headers.get("content-type");
      if (type) res.set("Content-Type", type);
      if (!response.body) {
        res.end();
        return;
      }
      await pipeline(response.body, limitResult, res, { signal });
    } finally {
      await handler.close();
    }
  }

  return (req, res, next) => {
    if (req.url !== endpoint) return next();
    res.set("Cache-Control", "no-store");
    res.locals.probe = {};
    proof(req, res, () => {
      if (!hasVerifiedWebTls(req)) return reject(res, 403);
      if (Date.now() >= reset) {
        requests = 0;
        reset = Date.now() + 60000;
      }
      if (++requests > 40 || active >= 4) {
        res.set("Retry-After", "60");
        return reject(res, 429);
      }
      active++;
      const controller = new AbortController();
      const timer = setTimeout(() => {
        controller.abort();
        reject(res, 504);
      }, 10000);
      res.once("close", () => controller.abort());
      void exchange(req, res, controller.signal)
        .catch(() => {
          if (!controller.signal.aborted) reject(res, 500);
        })
        .finally(() => {
          clearTimeout(timer);
          active--;
        });
    });
  };
}
