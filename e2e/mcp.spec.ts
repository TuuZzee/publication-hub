import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { connectMcp } from "../apps/mcp/test/stdio-client";
import { access, removeFixtureDraft } from "./admin-fixture";

const mcpEntrypoint = resolve("apps/mcp/dist/main.js");

test("stdio calls reach the production rewrite and revoked machine access cannot create drafts", async ({
  baseURL,
  request,
  playwright,
}) => {
  const credential = process.env.PH_E2E_MCP_TOKEN;
  const expired = process.env.PH_E2E_EXPIRED_MCP_TOKEN;
  if (!credential || !expired || !baseURL) throw new Error("Missing isolated MCP fixtures.");

  const { client, diagnostics, errors } = await connectMcp(mcpEntrypoint, baseURL, credential);
  const fixtureControl = await playwright.request.newContext({ baseURL });
  let draftId: string | undefined;
  const args = {
    title: "MCP test draft",
    slug: `mcp-${randomUUID()}`,
    body: "# Private draft from stdio",
  };
  const unknownSlug = `absent-${randomUUID()}`;
  try {
    expect((await client.listTools()).tools.map(({ name }) => name).sort()).toEqual([
      "create_draft",
      "get_post",
      "list_posts",
    ]);
    const list = await client.callTool({ name: "list_posts" });
    const content = list.structuredContent;
    const summaries =
      content && typeof content === "object" && "data" in content ? content.data : undefined;
    expect(summaries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ slug: "notes-from-the-riverside", status: "published" }),
      ]),
    );
    if (!Array.isArray(summaries)) throw new Error("Missing public summaries.");
    for (const summary of summaries) {
      expect(summary.status).toBe("published");
      expect(summary).not.toHaveProperty("body");
    }
    const article = await client.callTool({
      name: "get_post",
      arguments: { slug: "notes-from-the-riverside" },
    });
    expect(article.structuredContent).toMatchObject({
      status: "published",
      body: expect.stringContaining("## A quieter route"),
    });

    const created = await client.callTool({ name: "create_draft", arguments: args });
    expect(created.structuredContent).toMatchObject({
      ...args,
      id: expect.any(String),
      status: "draft",
      publishedAt: null,
    });
    const createdPost = created.structuredContent;
    if (
      !createdPost ||
      typeof createdPost !== "object" ||
      !("id" in createdPost) ||
      typeof createdPost.id !== "string"
    ) {
      throw new Error("No draft ID returned.");
    }
    draftId = createdPost.id;
    const hidden = await client.callTool({ name: "get_post", arguments: { slug: args.slug } });
    expect(hidden).toEqual(
      await client.callTool({ name: "get_post", arguments: { slug: unknownSlug } }),
    );
    expect(hidden).toMatchObject({
      isError: true,
      content: [{ type: "text", text: expect.stringMatching(/^POST_NOT_FOUND:/) }],
    });
    expect((await request.get(`/api/posts/${args.slug}`)).status()).toBe(404);

    const authorization = { authorization: `Bearer ${credential}` };
    expect((await request.get("/api/admin/posts", { headers: authorization })).status()).toBe(401);
    expect(
      (
        await request.post(`/api/admin/posts/${draftId}/publish`, { headers: authorization })
      ).status(),
    ).toBe(401);
    const session = await request.get("/api/auth/session", { headers: authorization });
    expect(await session.json()).toEqual({ authenticated: false });
    expect(session.headers()["set-cookie"]).toBeUndefined();

    const { base } = await access(request, baseURL);
    const adminDraft = await request.get(`${base}/${draftId}`);
    expect(adminDraft.status()).toBe(200);
    expect(await adminDraft.json()).toMatchObject({ ...args, status: "draft" });

    for (const key of [undefined, "invalid-fixture-key", expired]) {
      const other = await connectMcp(mcpEntrypoint, baseURL, key);
      try {
        const denied = await other.client.callTool({
          name: "create_draft",
          arguments: { ...args, slug: unknownSlug },
        });
        expect(denied).toMatchObject({
          isError: true,
          content: [{ type: "text", text: expect.stringMatching(/^INVALID_API_KEY:/) }],
        });
        expect((await other.client.callTool({ name: "list_posts" })).isError).toBeFalsy();
      } finally {
        await other.client.close();
      }
    }

    const issued = await fixtureControl.post("/api/session-fixture", {
      headers: { origin: baseURL },
    });
    expect(issued.status()).toBe(201);
    const { csrfToken } = await issued.json();
    const revoked = await fixtureControl.delete("/api/session-fixture/mcp-credential", {
      headers: { origin: baseURL, "x-csrf-token": csrfToken },
    });
    expect(revoked.status()).toBe(204);
    const denied = await client.callTool({
      name: "create_draft",
      arguments: { ...args, slug: unknownSlug },
    });
    expect(denied).toMatchObject({
      isError: true,
      content: [{ type: "text", text: expect.stringMatching(/^INVALID_API_KEY:/) }],
    });
    expect(
      (await client.callTool({ name: "get_post", arguments: { slug: "notes-from-the-riverside" } }))
        .isError,
    ).toBeFalsy();
    expect(errors.map(({ name }) => name)).toEqual([]);
    expect(diagnostics() === "").toBe(true);
  } finally {
    await Promise.all([
      client.close(),
      fixtureControl.dispose(),
      draftId ? removeFixtureDraft(request, baseURL, draftId) : undefined,
    ]);
  }
});
