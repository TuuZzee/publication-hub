import { PublishedPostSchema, PublishedPostListSchema } from "@publication-hub/contracts";
import { mkdtemp, readFile, stat, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createVerifier } from "../src/mcp/authorization.ts";
import { probeConfig } from "../src/mcp/probe.ts";
import { randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { Logger, type INestApplication } from "@nestjs/common";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createApi } from "../src/bootstrap.ts";
import { applyMigrations } from "../src/database/migrations.ts";
import { posts } from "../src/database/schema.ts";
import { PostsService } from "../src/posts/posts.service.ts";
import { createIsolatedDatabase } from "./isolated-database.ts";

const issuer = "https://probe-test.authkit.app";
const origin = "https://probe.example.test";
const resource = origin + "/api/mcp";
const rev = "2026-07-28";
const env = {
  HOST: "127.0.0.1",
  NODE_ENV: "test",
  TEST_DATABASE_URL: process.env.TEST_DATABASE_URL,
  SESSION_SECRET: randomBytes(32).toString("base64url"),
  WEB_PROXY_SECRET: randomBytes(32).toString("base64url"),
  PUBLIC_BASE_URL: origin,
  PH_PROBE_ISSUER: issuer,
  PH_PROBE_SUBJECT: "fixture-user",
  PH_PROBE_CLIENT: "fixture-client",
  PH_PROBE_CONSENT: "fixture-consent",
  PH_PROBE_MODE: "manual",
  PH_PROBE_UNTIL: new Date(Date.now() + 3600000).toISOString(),
};
const pair = await generateKeyPair("RS256");
async function sign(overrides: Record<string, unknown> = {}, kid = "fixture", typ = "JWT") {
  return new SignJWT({
    iss: issuer,
    aud: resource,
    sub: env.PH_PROBE_SUBJECT,
    client_id: env.PH_PROBE_CLIENT,
    sid: env.PH_PROBE_CONSENT,
    scope: "posts:read posts:draft:create",
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 300,
    ...overrides,
  })
    .setProtectedHeader({ alg: "RS256", kid, typ })
    .sign(pair.privateKey);
}
const token = await sign();
let database: Awaited<ReturnType<typeof createIsolatedDatabase>>;
let api: INestApplication;
let web: Server;
let keys: Server;
let base: string;
const address = (server: Server) => (server.address() as AddressInfo).port;
const rawFetch = globalThis.fetch;
const webModule = new URL("../../web/scripts/mcp-probe.mjs", import.meta.url).href;

async function start(mode: string) {
  api = await createApi(database.url, { ...env, PH_PROBE_MODE: mode }, undefined, true);
  await api.listen(0, "127.0.0.1");
  const { createProbeIngress } = await import(webModule);
  web = createServer(createProbeIngress(env, address(api.getHttpServer())));
  web.listen(0, "127.0.0.1");
  await once(web, "listening");
  base = "http://127.0.0.1:" + address(web);
}
async function stop() {
  web?.closeAllConnections();
  web?.close();
  if (api?.getHttpServer().listening) await api.close();
}
beforeAll(async () => {
  database = await createIsolatedDatabase();
  await applyMigrations(database);
  const key = await exportJWK(pair.publicKey);
  keys = createServer((_req, res) =>
    res.end(JSON.stringify({ keys: [{ ...key, kid: "fixture", alg: "RS256" }] })),
  );
  keys.listen(0, "127.0.0.1");
  await once(keys, "listening");
  vi.stubGlobal("fetch", (url: string | URL | Request, init?: RequestInit) => {
    if (String(url) === issuer + "/oauth2/jwks")
      return rawFetch("http://127.0.0.1:" + address(keys), init);
    throw new Error("Unexpected network request");
  });
  await start("manual");
});
afterAll(async () => {
  vi.unstubAllGlobals();
  keys?.close();
  await stop();
  await database?.dispose();
});

function connect(bearer = token) {
  const client = new Client(
    { name: "fixture", version: "1.0.0" },
    { versionNegotiation: { mode: "auto" } },
  );
  const transport = new StreamableHTTPClientTransport(new URL(base + "/api/mcp"), {
    requestInit: { headers: { authorization: "Bearer " + bearer, "x-forwarded-proto": "https" } },
    fetch: rawFetch,
  });
  return client.connect(transport).then(() => client);
}

it("negotiates the modern SDK profile and returns only public data", async () => {
  const client = await connect();
  try {
    expect((await client.listTools()).tools.map((t) => t.name)).toEqual([
      "list_posts",
      "get_post",
      "create_draft",
    ]);
    const service = api.get(PostsService);
    await service.seedSample(
      { slug: "public-test", title: "Public", body: "Published fixture" },
      true,
    );
    const read = () => client.callTool({ name: "get_post", arguments: { slug: "public-test" } });
    const published = await read();
    expect(PublishedPostSchema.parse(published.structuredContent).body).toBe("Published fixture");
    const { id, updatedAt } = PublishedPostSchema.parse(published.structuredContent);
    await service.unpublishPost(String(id), String(updatedAt));
    expect((await read()).isError).toBe(true);
    expect(
      PublishedPostListSchema.parse(
        (await client.callTool({ name: "list_posts", arguments: {} })).structuredContent,
      ).data,
    ).toEqual([]);
  } finally {
    await client.close();
  }
});

const tls = { "x-forwarded-proto": "https" };
const meta = {
  "io.modelcontextprotocol/protocolVersion": rev,
  "io.modelcontextprotocol/clientCapabilities": {},
};
function post(
  method = "tools/list",
  params: Record<string, unknown> = {},
  extra: Record<string, string> = {},
  bearer = token,
  signal?: AbortSignal,
) {
  const headers = {
    ...tls,
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    "mcp-protocol-version": rev,
    "mcp-method": method,
    ...(method === "tools/call" ? { "mcp-name": String(params.name) } : {}),
    authorization: "Bearer " + bearer,
    ...extra,
  };
  return rawFetch(base + "/api/mcp", {
    method: "POST",
    headers,
    signal,
    body: JSON.stringify({
      jsonrpc: "2.0",
      ...(method.startsWith("notifications/") ? {} : { id: 1 }),
      method,
      params: { _meta: meta, ...params },
    }),
  });
}

it("serves trusted discovery but rejects direct, cookie, spoofed and ambiguous access", async () => {
  const path = "/.well-known/oauth-protected-resource/api/mcp";
  const info = await rawFetch(base + path, {
    headers: { ...tls, "x-forwarded-host": "wrong.test", cookie: "private=x" },
  });
  expect(await info.json()).toMatchObject({
    resource,
    authorization_servers: [issuer],
    scopes_supported: ["posts:read", "posts:draft:create"],
  });
  expect(info.headers.has("set-cookie")).toBe(false);
  const challenge = await rawFetch(base + "/api/mcp", {
    method: "POST",
    headers: { ...tls, cookie: "private=x", "x-ph-web-proxy": "spoof" },
  });
  expect(challenge.status).toBe(401);
  expect(challenge.headers.get("www-authenticate")).toContain(origin + path);
  expect(challenge.headers.get("cache-control")).toBe("no-store");
  expect(challenge.headers.get("x-request-id")).toBeTruthy();
  const direct = await api.getUrl();
  expect(
    (
      await rawFetch(direct + "/api/mcp", {
        method: "POST",
        headers: { ...tls, authorization: "Bearer " + token },
      })
    ).status,
  ).toBe(403);
  for (const path of [
    "/api/%6dcp",
    "/api/mcp/",
    "/api/mcp?foo",
    "/api/admin/posts",
    "/internal/health/ready",
  ]) {
    expect((await rawFetch(base + path, { headers: tls })).status).toBe(404);
  }
  expect((await rawFetch(base + "/api/mcp", { headers: tls })).status).toBe(405);
  expect((await post("tools/list", {}, { origin: "https://wrong.test" })).status).toBe(403);
  expect((await post("tools/list", {}, { "x-forwarded-proto": "http" })).status).toBe(403);
  expect((await post("tools/list", {}, { authorization: "Bearer bad, Bearer bad" })).status).toBe(
    400,
  );
});

it("rejects other grants, profiles, algorithms and time windows before discovery", async () => {
  for (const bad of [
    "broken",
    "phd_" + "x".repeat(43),
    await sign({}, "unknown"),
    await sign({}, "fixture", "id_token"),
    await sign({ iss: "https://wrong.test" }),
    await sign({ aud: "client" }),
    await sign({ aud: [resource, "other"] }),
    await sign({ sid: undefined }),
    await sign({ exp: 0 }),
    await sign({ token_use: "id" }),
    await sign({ sub: env.PH_PROBE_CLIENT, sid: undefined }),
    await new SignJWT({})
      .setProtectedHeader({ alg: "HS256", kid: "fixture" })
      .sign(randomBytes(32)),
    await sign({ exp: undefined }),
    await sign({ nbf: Math.floor(Date.now() / 1000) + 120 }),
    token.slice(0, -12) + "AAAAAAAAAAAA",
  ]) {
    expect((await post("tools/list", {}, {}, bad)).status).toBe(401);
  }
  for (const claims of [
    { client_id: "other" },
    { sub: "other" },
    { sid: "retired" },
    { scope: "openid" },
  ]) {
    expect((await post("tools/list", {}, {}, await sign(claims))).status).toBe(403);
  }
});

it("rejects downgrade, mismatched mirrors, unsupported tools and unauthorized writes", async () => {
  expect((await post("tools/list", {}, { "mcp-method": "ping" })).status).toBe(400);
  expect((await post("tools/list", {}, { "mcp-protocol-version": "2025-11-25" })).status).toBe(400);
  expect((await post("tools/list", { _meta: {} })).status).toBe(400);
  expect((await post("tools/list", {}, { "content-type": "text/plain" })).status).toBe(415);
  expect((await post("tools/list", {}, { accept: "application/json" })).status).toBe(406);
  expect(
    (await post("tools/call", { name: "create_draft" }, { "mcp-name": "get_post" })).status,
  ).toBe(400);
  expect((await post("tools/call", { name: "publish" })).status).toBe(403);
  const denied = await post(
    "tools/call",
    { name: "create_draft" },
    {},
    await sign({ scope: "posts:read" }),
  );
  expect(denied.status).toBe(403);
  expect(denied.headers.get("www-authenticate")).toContain("posts:draft:create");
  const notification = await post("notifications/cancelled", { requestId: 10 });
  expect(notification.status).toBe(202);
  expect(await notification.text()).toBe("");
});

it("rejects notification writes and oversized input at the private adapter", async () => {
  const apiUrl = await api.getUrl();
  const direct = (body: string) =>
    rawFetch(apiUrl + "/api/mcp", {
      method: "POST",
      headers: {
        "x-ph-web-proxy": env.WEB_PROXY_SECRET,
        authorization: "Bearer " + token,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-method": "tools/call",
        "mcp-name": "create_draft",
        "mcp-protocol-version": rev,
      },
      body,
    });

  expect(
    (
      await direct(
        JSON.stringify({
          jsonrpc: "2.0",
          method: "tools/call",
          params: { _meta: meta, name: "create_draft", arguments: { fixture: "manual" } },
        }),
      )
    ).status,
  ).toBe(400);
  expect((await direct("x".repeat(640 * 1024 + 1))).status).toBe(413);
});

it("returns sanitized negotiation errors through Web before dispatch", async () => {
  await stop();
  await start("manual");
  const log = vi.spyOn(Logger.prototype, "log");
  const dispatch = vi.spyOn(api.get(PostsService), "createDraft");
  const versionKey = "io.modelcontextprotocol/protocolVersion";
  const other = "2099-01-01";
  const params = { name: "create_draft", arguments: { fixture: "manual" } };
  const unsupported = { supported: [rev], requested: other };
  const mismatch = { code: -32020, message: "HeaderMismatch" };
  async function check(response: Response, status: number, error: object, negotiation: string) {
    expect(response.status).toBe(status);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toEqual({ jsonrpc: "2.0", id: 1, error });
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({
        requestId: response.headers.get("x-request-id"),
        mcp: expect.objectContaining({ negotiation }),
      }),
    );
  }
  try {
    const headers = new Headers({
      ...tls,
      authorization: "Bearer " + token,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-method": "tools/call",
      "mcp-protocol-version": rev,
      "mcp-name": params.name,
    });
    for (const field of ["mcp-name", "mcp-method", "mcp-protocol-version"]) {
      const incomplete = new Headers(headers);
      incomplete.delete(field);
      await check(
        await rawFetch(base + "/api/mcp", {
          method: "POST",
          headers: incomplete,
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: { ...params, _meta: meta },
          }),
        }),
        400,
        mismatch,
        "missing",
      );
    }
    await check(await post("tools/call", { ...params, _meta: {} }), 400, mismatch, "missing");
    await check(
      await post("tools/call", params, { "mcp-protocol-version": other }),
      400,
      mismatch,
      "mismatch",
    );
    await check(
      await post("tools/call", params, { "mcp-name": "wrong" }),
      400,
      mismatch,
      "mismatch",
    );
    await check(
      await post(
        "tools/call",
        { ...params, _meta: { ...meta, [versionKey]: other } },
        { "mcp-protocol-version": other },
      ),
      400,
      { code: -32022, message: "Unsupported protocol version", data: unsupported },
      "unsupported",
    );
    await check(
      await post("private-rpc-sentinel"),
      404,
      { code: -32601, message: "Method not found" },
      "supported",
    );
    await check(
      await post(
        "initialize",
        { protocolVersion: "2025-11-25", _meta: undefined },
        { "mcp-protocol-version": "2025-11-25" },
      ),
      400,
      {
        code: -32022,
        message: "Unsupported protocol version",
        data: { supported: [rev], requested: "2025-11-25" },
      },
      "legacy",
    );
    expect((await post("tools/call", { name: "publish" })).status).toBe(403);
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({ mcp: { revision: other, negotiation: "unsupported" } }),
    );
    await check(
      await post(
        "tools/list",
        { _meta: { ...meta, [versionKey]: "private-date-sentinel" } },
        { "mcp-protocol-version": "private-date-sentinel" },
      ),
      400,
      mismatch,
      "mismatch",
    );
    expect(JSON.stringify(log.mock.calls)).not.toContain("private-date-sentinel");
    expect(JSON.stringify(log.mock.calls)).not.toContain("private-rpc-sentinel");
    expect(dispatch).not.toHaveBeenCalled();
  } finally {
    log.mockRestore();
    dispatch.mockRestore();
  }
});

it("separates missing grants from local denial and excludes agent tokens", async () => {
  await stop();
  await start("manual");
  const before = await database.db.select().from(posts);
  const reader = await sign({ scope: "posts:read" });
  const list = (bearer: string) => post("tools/list", {}, {}, bearer);
  const write = (bearer: string) =>
    post("tools/call", { name: "create_draft", arguments: { fixture: "manual" } }, {}, bearer);
  expect(await (await list(reader)).text()).not.toContain("create_draft");
  expect(await (await list(token)).text()).toContain("create_draft");
  for (const [response, scope] of [
    [await list(await sign({ scope: "openid" })), "posts:read"],
    [await write(reader), "posts:read posts:draft:create"],
  ] as const) {
    expect(response.status).toBe(403);
    const challenge = response.headers.get("www-authenticate");
    expect(challenge).toContain('error="insufficient_scope"');
    expect(challenge).toContain('scope="' + scope + '"');
    expect(challenge).toContain(origin + "/.well-known/oauth-protected-resource/api/mcp");
  }
  const agent = await sign({ sub_profile: "ai_agent" });
  expect((await list(agent)).status).toBe(401);
  expect((await write(agent)).status).toBe(401);
  const changed = await write(await sign({ sid: "changed", scope: "openid" }));
  await stop();
  await start("read");
  for (const denied of [changed, await write(token), await write(reader)]) {
    expect(denied.status).toBe(403);
    expect(denied.headers.has("www-authenticate")).toBe(false);
  }
  expect(await (await list(token)).text()).not.toContain("create_draft");
  expect(await database.db.select().from(posts)).toEqual(before);
  await stop();
  await start("manual");
});

it("records the actual tool result separately from a successful HTTP stream", async () => {
  await stop();
  await start("read");
  const service = api.get(PostsService);
  const slug = "private-log-test";
  await service.seedSample({ slug, title: "Test", body: "private-content-sentinel" }, true);
  const logs = vi.spyOn(Logger.prototype, "log");
  async function read(args: Record<string, unknown>, result: string) {
    const response = await post("tools/call", { name: "get_post", arguments: args });
    expect(response.status).toBe(200);
    const stream = await response.text();
    if (result === "success") expect(stream).toContain("private-content-sentinel");
    else expect(stream).toContain('"isError":true');
    expect(logs).toHaveBeenCalledWith(
      expect.objectContaining({
        requestId: response.headers.get("x-request-id"),
        status: 200,
        outcome: "success",
        mcp: { revision: rev, negotiation: "supported", operation: "get_post", result },
      }),
    );
  }
  try {
    await read({ slug }, "success");
    const article = await service.getPublishedBySlug(slug);
    await service.unpublishPost(String(article.id), String(article.updatedAt));
    await read({ slug }, "tool_error");
    await read({ slug: "private-invalid!" }, "input_rejected");
    const recorded = JSON.stringify(logs.mock.calls);
    for (const value of [
      token,
      slug,
      "private-content-sentinel",
      "private-invalid!",
      env.PH_PROBE_SUBJECT,
      env.PH_PROBE_CONSENT,
    ])
      expect(recorded).not.toContain(value);
  } finally {
    logs.mockRestore();
  }
});

it("records interruption when the Web client disconnects during a pending read", async () => {
  const logs = vi.spyOn(Logger.prototype, "log");
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const service = api.get(PostsService);
  const read = vi.spyOn(service, "getPublishedBySlug").mockImplementationOnce(async () => {
    await pending;
    throw new Error("private-error-sentinel");
  });
  const controller = new AbortController();
  try {
    const response = post(
      "tools/call",
      { name: "get_post", arguments: { slug: "private-slug" } },
      {},
      token,
      controller.signal,
    ).catch(() => undefined);
    await vi.waitFor(() => expect(read).toHaveBeenCalled());
    controller.abort();
    await response;
    await vi.waitFor(() =>
      expect(logs).toHaveBeenCalledWith(
        expect.objectContaining({
          requestId: expect.any(String),
          interrupted: true,
          outcome: "failure",
          mcp: expect.objectContaining({ operation: "get_post", result: "interrupted" }),
        }),
      ),
    );
    expect(JSON.stringify(logs.mock.calls)).not.toContain("private-slug");
  } finally {
    release();
    read.mockRestore();
    logs.mockRestore();
  }
});

it("prevents substitution and reconciles concurrent and uncertain writes across restarts", async () => {
  await stop();
  await start("manual");
  const client = await connect();
  const submit = (args: Record<string, unknown>) =>
    client.callTool({ name: "create_draft", arguments: args });
  const logs = vi.spyOn(Logger.prototype, "log");
  const marker = "private-argument-sentinel";
  try {
    for (const args of [
      { fixture: "scheduled" },
      { fixture: "manual", body: marker },
      { fixture: "manual", slug: "other" },
    ]) {
      const denied = await submit(args);
      expect(denied.isError).toBe(true);
      expect(JSON.stringify(denied)).not.toContain(marker);
    }
    const results = await Promise.all([
      submit({ fixture: "manual" }),
      submit({ fixture: "manual" }),
    ]);
    expect(results.filter((r) => !r.isError)).toHaveLength(1);
    expect(JSON.stringify(results)).toContain("SLUG_CONFLICT");
    expect(JSON.stringify(results)).not.toContain("fictional");
    const recorded = JSON.stringify(logs.mock.calls);
    expect(recorded).toContain("create_draft");
    for (const value of [
      token,
      marker,
      env.PH_PROBE_CONSENT,
      "fictional draft",
      env.WEB_PROXY_SECRET,
    ])
      expect(recorded).not.toContain(value);
    expect(results.find((r) => !r.isError)?.structuredContent).toEqual({
      slug: "pr19-manual-probe",
      status: "draft",
    });
    expect(
      (await client.callTool({ name: "get_post", arguments: { slug: "pr19-manual-probe" } }))
        .isError,
    ).toBe(true);
  } finally {
    logs.mockRestore();
    await client.close();
  }
  const write = () =>
    post("tools/call", { name: "create_draft", arguments: { fixture: "scheduled" } });
  await stop();
  await start("scheduled");
  const interrupted = await write();
  expect(interrupted.headers.get("content-type")).toContain("text/event-stream");
  await interrupted.body?.cancel();
  const records = async () =>
    (await database.db.select().from(posts)).filter((p) => p.slug.startsWith("pr19-"));
  await expect.poll(async () => (await records()).length).toBe(2);
  const before = await records();
  await stop();
  await start("scheduled");
  expect(await (await write()).text()).toContain("SLUG_CONFLICT");
  expect(await records()).toEqual(before);
  for (const row of before) {
    expect(row.status).toBe("draft");
    expect((await rawFetch((await api.getUrl()) + "/api/posts/" + row.slug)).status).toBe(404);
  }
  expect(await (await rawFetch((await api.getUrl()) + "/api/posts")).json()).toMatchObject({
    data: [],
  });
  await stop();
  await start("read");
  expect((await write()).status).toBe(403);
  const list = await post();
  expect(list.headers.get("content-type")).toContain("application/json");
  expect(await list.text()).not.toContain("create_draft");
});

it("observes only a verified consent in deny-only mode without granting first-bearer access", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ph-consent-"));
  const file = join(dir, "observed");
  try {
    const observe = createVerifier(
      probeConfig(
        {
          ...env,
          PH_PROBE_MODE: "identify",
          PH_PROBE_CONSENT: undefined,
          PH_PROBE_CONSENT_FILE: file,
        },
        database.url,
      ),
    );
    expect(await observe("Bearer " + (await sign({ sub: "other" })))).toBe(403);
    expect(await observe("Bearer " + (await sign({ sub_profile: "ai_agent" })))).toBe(401);
    await expect(stat(file)).rejects.toMatchObject({ code: "ENOENT" });
    expect(await observe("Bearer " + token)).toBe(403);
    expect((await stat(file)).mode & 0o777).toBe(0o600);
    expect(await readFile(file, "utf8")).toBe(env.PH_PROBE_CONSENT);
    expect(await observe("Bearer " + (await sign({ sid: "other" })))).toBe(403);
    expect(await readFile(file, "utf8")).toBe(env.PH_PROBE_CONSENT);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it("refuses attempts beyond the write budget and fails closed without signing keys", async () => {
  await stop();
  await start("manual");
  for (let i = 0; i < 6; i++) {
    const response = await post("tools/call", {
      name: "create_draft",
      arguments: { fixture: "other" },
    });
    expect(await response.text()).toContain("VALIDATION_FAILED");
  }
  const limited = await post("tools/call", {
    name: "create_draft",
    arguments: { fixture: "manual" },
  });
  expect(limited.status).toBe(429);
  expect(limited.headers.get("retry-after")).toBeTruthy();
  const verify = createVerifier(probeConfig(env, database.url));
  const unavailable = vi
    .spyOn(globalThis, "fetch")
    .mockRejectedValueOnce(new Error("JWKS offline"));
  try {
    expect(await verify("Bearer " + token)).toBe(401);
  } finally {
    unavailable.mockRestore();
  }
});

it("keeps the ordinary API closed even with a valid Web proof", async () => {
  await stop();
  const normal = await createApi(database.url, {
    NODE_ENV: "test",
    PUBLIC_BASE_URL: origin,
    SESSION_SECRET: env.SESSION_SECRET,
    WEB_PROXY_SECRET: env.WEB_PROXY_SECRET,
  });
  try {
    await normal.listen(0, "127.0.0.1");
    for (const path of [
      "/api/mcp",
      "/api/%6dcp",
      "/.well-known/oauth-protected-resource/api/mcp",
    ]) {
      const response = await rawFetch((await normal.getUrl()) + path, {
        method: "POST",
        headers: { "x-ph-web-proxy": env.WEB_PROXY_SECRET, authorization: "Bearer " + token },
      });
      expect(response.status).toBe(404);
    }
  } finally {
    await normal.close();
  }
});
