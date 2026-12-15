import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { article, draft, draftInput, list } from "./fixtures.js";
import { connectMcp } from "./stdio-client.js";

const mcpEntrypoint = fileURLToPath(new URL("../dist/main.js", import.meta.url));
const token = "private-stdio-fixture";
const signal = { timeout: 4_000 };

async function fixture(port = 0) {
  let shutdown: Promise<void> | undefined;
  const calls: {
    method?: string;
    path?: string;
    authenticated: boolean;
    cookies: boolean;
    body?: unknown;
  }[] = [];
  let pending: ServerResponse | undefined;
  let onPending: (() => void) | undefined;
  const server = createServer(async (req, res) => {
    const call: (typeof calls)[number] = {
      method: req.method,
      path: req.url,
      authenticated: req.headers.authorization === `Bearer ${token}`,
      cookies: Boolean(req.headers.cookie),
    };
    calls.push(call);
    const send = (status: number, data: unknown) =>
      res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(data));
    const failure = (status: number, code: string) =>
      send(status, { error: { code, message: token, requestId: token } });
    if (req.url?.startsWith("/api/posts?")) {
      const query = new URL(req.url, "http://localhost").searchParams;
      const page = Number(query.get("page"));
      const limit = Number(query.get("limit"));
      send(200, page === 1 ? list : { data: [], pagination: { page, limit, total: 1 } });
    } else if (req.url === "/api/posts/public-article") {
      send(200, article);
    } else if (req.url === "/api/posts/pending") {
      pending = res;
      onPending?.();
    } else if (req.url === "/api/integrations/drafts" && req.method === "POST") {
      let text = "";
      for await (const chunk of req) text += String(chunk);
      call.body = JSON.parse(text);
      if (!call.authenticated) failure(401, "INVALID_API_KEY");
      else if ((call.body as { slug: string }).slug === "duplicate") failure(409, "SLUG_CONFLICT");
      else send(201, draft);
    } else {
      failure(404, "POST_NOT_FOUND");
    }
  });
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No fixture port.");
  return {
    port: address.port,
    origin: `http://127.0.0.1:${address.port}`,
    calls,
    async waitForRequest() {
      if (!pending)
        await new Promise<void>((resolve) => {
          onPending = resolve;
        });
      if (!pending) throw new Error("No pending HTTP response.");
      return pending;
    },
    close() {
      shutdown ??= new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      });
      return shutdown;
    },
  };
}

it.each([
  ["legacy", "2025-11-25"],
  ["auto", "2026-07-28"],
] as const)(
  "serves exactly three tools over real stdio in %s mode",
  async (mode, version) => {
    const api = await fixture();
    try {
      const { client, transport, diagnostics, errors } = await connectMcp(
        mcpEntrypoint,
        api.origin,
        token,
        mode,
      );
      const pid = transport.pid;
      try {
        expect(client.getNegotiatedProtocolVersion()).toBe(version);
        expect(client.getServerVersion()).toEqual({ name: "publishing-hub", version: "0.1.0" });
        expect(client.getServerCapabilities()).toMatchObject({ tools: {} });
        for (const unrelated of ["resources", "prompts", "sampling", "elicitation"]) {
          expect(client.getServerCapabilities()).not.toHaveProperty(unrelated);
        }
        const { tools } = await client.listTools();
        expect(tools.map(({ name }) => name).sort()).toEqual([
          "create_draft",
          "get_post",
          "list_posts",
        ]);
        for (const tool of tools) {
          if (tool.name === "create_draft") {
            expect(tool.annotations).toMatchObject({ readOnlyHint: false, idempotentHint: false });
            expect(tool.description).toMatch(/user approval/i);
          } else {
            expect(tool.annotations).toMatchObject({ readOnlyHint: true });
            expect(tool.description).toMatch(/author-provided/i);
          }
          expect(tool.inputSchema).toMatchObject({ type: "object", additionalProperties: false });
          expect(tool.outputSchema?.type).toBe("object");
        }
        expect(
          tools.find(({ name }) => name === "list_posts")?.inputSchema.properties,
        ).toMatchObject({
          page: { type: "integer", default: 1, maximum: 999_999_999 },
          limit: { type: "integer", default: 10, maximum: 50 },
        });
        expect(tools.find(({ name }) => name === "create_draft")?.inputSchema.required).toEqual([
          "title",
          "body",
          "slug",
        ]);

        const read = await client.callTool({ name: "list_posts" }, signal);
        expect(read.structuredContent).toEqual(list);
        expect(read.content).toHaveLength(1);
        const empty = await client.callTool(
          { name: "list_posts", arguments: { page: 2, limit: 3 } },
          signal,
        );
        expect(empty.structuredContent).toEqual({
          data: [],
          pagination: { page: 2, limit: 3, total: 1 },
        });
        const post = await client.callTool(
          { name: "get_post", arguments: { slug: article.slug } },
          signal,
        );
        expect(post.structuredContent).toEqual(article);
        const created = await client.callTool(
          { name: "create_draft", arguments: draftInput },
          signal,
        );
        expect(created.structuredContent).toEqual(draft);

        const count = api.calls.length;
        for (const [name, args] of [
          ["get_post", { slug: "../admin" }],
          ["create_draft", { ...draftInput, status: "published", [token]: token }],
          ["create_draft", { ...draftInput, body: "" }],
          ["list_posts", { limit: 51 }],
          ["list_posts", { page: 1.5 }],
        ] as const) {
          const invalid = await client.callTool({ name, arguments: args }, signal);
          expect(invalid.isError).toBe(true);
          expect(JSON.stringify(invalid).includes(token)).toBe(false);
          expect(JSON.stringify(invalid)).toContain("VALIDATION_FAILED");
        }
        expect(api.calls).toHaveLength(count);
        for (const [name, args, code] of [
          ["get_post", { slug: "private-draft" }, "POST_NOT_FOUND"],
          ["create_draft", { ...draftInput, slug: "duplicate" }, "SLUG_CONFLICT"],
        ] as const) {
          const error = await client.callTool({ name, arguments: args }, signal);
          expect(error.isError).toBe(true);
          expect(error.content[0]).toMatchObject({
            type: "text",
            text: expect.stringMatching(`^${code}:`),
          });
          expect(JSON.stringify(error).includes(token)).toBe(false);
        }
        expect((await client.callTool({ name: "list_posts" }, signal)).structuredContent).toEqual(
          list,
        );
        expect(
          api.calls
            .filter(({ authenticated }) => authenticated)
            .every(({ path }) => path === "/api/integrations/drafts"),
        ).toBe(true);
        expect(api.calls.every(({ cookies }) => !cookies)).toBe(true);
        expect(api.calls.find(({ authenticated }) => authenticated)?.body).toEqual(draftInput);
        expect(errors.map(({ name }) => name)).toEqual([]);
        expect(diagnostics() === "").toBe(true);
      } finally {
        await client.close();
      }
      expect(pid).toBeTruthy();
      expect(() => process.kill(pid!, 0)).toThrow(/ESRCH/);
    } finally {
      await api.close();
    }
  },
  15_000,
);

it("starts without a credential and stays alive after an unavailable API", async () => {
  const api = await fixture();
  try {
    const { client } = await connectMcp(mcpEntrypoint, api.origin);
    try {
      expect((await client.listTools()).tools).toHaveLength(3);
      const missing = await client.callTool(
        { name: "create_draft", arguments: draftInput },
        signal,
      );
      expect(missing).toMatchObject({
        isError: true,
        content: [
          {
            type: "text",
            text: expect.stringMatching(/^INVALID_API_KEY:.*PH_MCP_API_KEY/),
          },
        ],
      });
      expect(api.calls).toHaveLength(0);
      expect((await client.callTool({ name: "list_posts" }, signal)).structuredContent).toEqual(
        list,
      );
      await api.close();
      for (let index = 0; index < 2; index++) {
        const unavailable = await client.callTool({ name: "list_posts" }, signal);
        expect(unavailable).toMatchObject({
          isError: true,
          content: [{ type: "text", text: expect.stringMatching(/^API_UNREACHABLE:/) }],
        });
      }
      const unavailableClient = await connectMcp(mcpEntrypoint, api.origin);
      try {
        expect((await unavailableClient.client.listTools()).tools).toHaveLength(3);
        const restored = await fixture(api.port);
        try {
          expect((await client.callTool({ name: "list_posts" }, signal)).structuredContent).toEqual(
            list,
          );
          expect(
            (await unavailableClient.client.callTool({ name: "list_posts" }, signal))
              .structuredContent,
          ).toEqual(list);
        } finally {
          await restored.close();
        }
      } finally {
        await unavailableClient.client.close();
      }
    } finally {
      await client.close();
    }
  } finally {
    await api.close();
  }
});

it.each(["disconnect", "SIGTERM"] as const)(
  "cancels an in-flight HTTP request and exits after %s",
  async (mode) => {
    const api = await fixture();
    try {
      const { client, transport } = await connectMcp(mcpEntrypoint, api.origin);
      try {
        const call = client
          .callTool({ name: "get_post", arguments: { slug: "pending" } }, signal)
          .catch(() => undefined);
        const response = await api.waitForRequest();
        const closed = once(response, "close");
        const pid = transport.pid;
        if (!pid) throw new Error("No MCP process to stop.");
        if (mode === "SIGTERM") process.kill(pid, "SIGTERM");
        else await client.close();
        await closed;
        expect(await call).toBeUndefined();
        await client.close();
        expect(() => process.kill(pid, 0)).toThrow(/ESRCH/);
      } finally {
        await client.close();
      }
    } finally {
      await api.close();
    }
  },
);

it.each([
  ["https://fixture-user:fixture-password@example.test", 1],
  ["http://127.0.0.1:1", 0],
])("exits on closed stdin and keeps stdout protocol-only for %s", async (origin, expectedCode) => {
  const child = spawn(process.execPath, [mcpEntrypoint], {
    cwd: tmpdir(),
    env: { PH_MCP_API_BASE_URL: origin, PH_MCP_API_KEY: token },
    stdio: "pipe",
  });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (data: Buffer) => {
    stdout += data.toString();
  });
  child.stderr.on("data", (data: Buffer) => {
    stderr += data.toString();
  });
  try {
    child.stdin.end();
    const [code] = await once(child, "close");
    expect(code).toBe(expectedCode);
    expect(stdout === "").toBe(true);
    expect(stderr.includes(token) || stderr.includes(origin)).toBe(false);
    if (expectedCode) expect(stderr).toMatch(/^PH_MCP_API_BASE_URL must be/);
    else expect(stderr === "").toBe(true);
  } finally {
    if (child.exitCode === null) child.kill();
  }
});
