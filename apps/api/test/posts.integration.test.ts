import { randomBytes } from "node:crypto";
import { Logger, type INestApplication } from "@nestjs/common";
import { ApiErrorResponseSchema, PostListSchema, PostSchema } from "@publication-hub/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import { createApi } from "../src/bootstrap.ts";
import { applyMigrations } from "../src/database/migrations.ts";
import { posts } from "../src/database/schema.ts";
import { PostsService } from "../src/posts/posts.service.ts";
import { createIsolatedDatabase } from "./isolated-database.ts";

const content = {
  title: "A draft",
  slug: "a-draft",
  body: "# Heading\n\nText with trailing space  \n",
  summary: "Summary",
};
let database: Awaited<ReturnType<typeof createIsolatedDatabase>>;
let app: INestApplication;
let service: PostsService;
let origin: string;

beforeAll(async () => {
  database = await createIsolatedDatabase();
  await applyMigrations(database);
  app = await createApi(database.url, {
    NODE_ENV: "test",
    SESSION_SECRET: randomBytes(32).toString("base64url"),
    PUBLIC_BASE_URL: "http://127.0.0.1:3100",
  });
  await app.listen(0, "127.0.0.1");
  service = app.get(PostsService);
  origin = await app.getUrl();
});
beforeEach(async () => {
  await database.db.delete(posts);
});
afterAll(async () => {
  try {
    await app?.close();
  } finally {
    await database?.dispose();
  }
});

async function expectError(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const { error } = ApiErrorResponseSchema.parse(await response.json());
  expect(error.code).toBe(code);
  expect(error.requestId).toMatch(/^[0-9a-f-]{36}$/);
  expect(response.headers.get("x-request-id")).toBe(error.requestId);
  return error;
}

describe("post lifecycle", () => {
  it("persists a draft, rejects duplicate slugs and validates the permitted write fields", async () => {
    const created = await service.createDraft(content);
    expect(PostSchema.parse(created)).toMatchObject({
      ...content,
      status: "draft",
      publishedAt: null,
    });
    expect(created.createdAt).toBe(created.updatedAt);
    expect(await service.getById(created.id)).toEqual(created);
    await expect(service.createDraft({ ...content, title: "Another post" })).rejects.toMatchObject({
      code: "SLUG_CONFLICT",
    });

    await expect(
      service.updateDraft(created.id, { slug: "new-slug", title: "New title" }, created.updatedAt),
    ).rejects.toBeInstanceOf(ZodError);
    await expect(
      service.updateDraft(created.id, { status: "published" }, created.updatedAt),
    ).rejects.toBeInstanceOf(ZodError);
    expect(await service.getById(created.id)).toEqual(created);
    const changed = await service.updateDraft(
      created.id,
      { title: "Updated", summary: null },
      created.updatedAt,
    );
    expect(changed).toMatchObject({
      ...created,
      title: "Updated",
      summary: null,
      updatedAt: expect.any(String),
    });
    expect(changed.updatedAt > created.updatedAt).toBe(true);
    expect(await service.getById(changed.id)).toEqual(changed);
    await expect(service.deleteDraft(changed.id, created.updatedAt)).rejects.toMatchObject({
      code: "POST_STATE_CONFLICT",
    });
    await service.deleteDraft(changed.id, changed.updatedAt);
    await expect(service.getById(changed.id)).rejects.toMatchObject({ code: "POST_NOT_FOUND" });
    await expect(service.deleteDraft(changed.id, changed.updatedAt)).rejects.toMatchObject({
      code: "POST_NOT_FOUND",
    });
  });

  it("publishes, unpublishes and republishes while protecting public visibility and timestamps", async () => {
    const draft = await service.createDraft(content);
    const path = origin + "/api/posts/" + draft.slug;
    const hidden = await expectError(await fetch(path), 404, "POST_NOT_FOUND");
    const missing = await expectError(
      await fetch(origin + "/api/posts/no-such-post"),
      404,
      "POST_NOT_FOUND",
    );
    expect(hidden.message).toBe(missing.message);

    const published = await service.publishDraft(draft.id, draft.updatedAt);
    expect(published).toMatchObject({
      ...draft,
      status: "published",
      publishedAt: expect.any(String),
      updatedAt: published.publishedAt,
    });
    expect(published.updatedAt > draft.updatedAt).toBe(true);
    const response = await fetch(path);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
    expect(PostSchema.parse(await response.json())).toEqual(published);
    const list = PostListSchema.parse(await (await fetch(origin + "/api/posts")).json());
    expect(list.pagination.total).toBe(1);
    expect(list.data[0]?.id).toBe(published.id);
    await expect(service.publishDraft(draft.id, published.updatedAt)).rejects.toMatchObject({
      code: "POST_STATE_CONFLICT",
    });
    await expect(
      service.updateDraft(draft.id, { title: "Illegal change" }, published.updatedAt),
    ).rejects.toMatchObject({ code: "POST_STATE_CONFLICT" });
    await expect(service.deleteDraft(draft.id, published.updatedAt)).rejects.toMatchObject({
      code: "POST_STATE_CONFLICT",
    });
    expect(await service.getById(draft.id)).toEqual(published);

    const unpublished = await service.unpublishPost(draft.id, published.updatedAt);
    expect(unpublished).toMatchObject({ ...draft, updatedAt: expect.any(String) });
    expect(unpublished.updatedAt > published.updatedAt).toBe(true);
    await expectError(await fetch(path), 404, "POST_NOT_FOUND");
    expect(PostListSchema.parse(await (await fetch(origin + "/api/posts")).json()).data).toEqual(
      [],
    );
    await expect(service.unpublishPost(draft.id, unpublished.updatedAt)).rejects.toMatchObject({
      code: "POST_STATE_CONFLICT",
    });

    const republished = await service.publishDraft(draft.id, unpublished.updatedAt);
    expect(republished.publishedAt).not.toBe(published.publishedAt);
    expect(republished.updatedAt > unpublished.updatedAt).toBe(true);
    expect(PostSchema.parse(await (await fetch(path)).json())).toEqual(republished);
    await expect(service.publishDraft(draft.id, draft.updatedAt)).rejects.toMatchObject({
      code: "POST_STATE_CONFLICT",
    });
  });

  it("revalidates existing Markdown in the transaction before publishing", async () => {
    // The database intentionally stores Markdown as text without the API character limit.
    const [legacy] = await database.db
      .insert(posts)
      .values({ ...content, body: "a".repeat(50_001) })
      .returning({ id: posts.id, updatedAt: posts.updatedAt });
    const expected = legacy.updatedAt.toISOString();
    await expect(service.publishDraft(legacy.id, expected)).rejects.toBeInstanceOf(ZodError);
    const [row] = await database.db.select().from(posts);
    expect(row).toMatchObject({ status: "draft", publishedAt: null, updatedAt: legacy.updatedAt });
  });

  it("advances the public revision even when the database's wall time is behind it", async () => {
    const later = new Date("2099-01-01T00:00:00.000Z");
    const [row] = await database.db
      .insert(posts)
      .values({ ...content, updatedAt: later })
      .returning();
    const result = await service.updateDraft(
      row.id,
      { title: "Next revision" },
      later.toISOString(),
    );
    expect(result.updatedAt).toBe("2099-01-01T00:00:00.001Z");
    await expect(
      service.updateDraft(row.id, { body: "Stale revision" }, later.toISOString()),
    ).rejects.toMatchObject({ code: "POST_STATE_CONFLICT" });
  });
});

describe("public API", () => {
  it("counts only published summaries, orders equal dates by ID and bounds pagination", async () => {
    const older = new Date("2026-12-06T01:00:00.000Z");
    const later = new Date("2026-12-07T01:00:00.000Z");
    await database.db.insert(posts).values([
      { ...content, slug: "private" },
      {
        ...content,
        id: "00000000-0000-4000-8000-000000000001",
        slug: "equal-first",
        status: "published",
        publishedAt: later,
      },
      {
        ...content,
        id: "00000000-0000-4000-8000-000000000002",
        slug: "equal-second",
        status: "published",
        publishedAt: later,
      },
      {
        ...content,
        id: "00000000-0000-4000-8000-000000000003",
        slug: "older",
        status: "published",
        publishedAt: older,
      },
    ]);
    const list = await fetch(origin + "/api/posts");
    expect(list.status).toBe(200);
    expect(list.headers.get("cache-control")).toBe("no-store");
    expect(list.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
    const body = PostListSchema.parse(await list.json());
    expect(body.pagination).toEqual({ page: 1, limit: 10, total: 3 });
    expect(body.data.map(({ slug }) => slug)).toEqual(["equal-second", "equal-first", "older"]);
    for (const post of body.data) expect(post).not.toHaveProperty("body");
    expect(
      PostListSchema.parse(await (await fetch(origin + "/api/posts?page=2&limit=2")).json()),
    ).toEqual({ data: [body.data[2]], pagination: { page: 2, limit: 2, total: 3 } });
    expect(
      PostListSchema.parse(
        await (await fetch(origin + "/api/posts?page=999999999&limit=50")).json(),
      ),
    ).toEqual({ data: [], pagination: { page: 999_999_999, limit: 50, total: 3 } });
  });

  it("rejects invalid query and slug input and exposes only read routes", async () => {
    for (const query of [
      "page=0",
      "limit=51",
      "page=1&page=2",
      "filter=drafts",
      "page=1000000000",
    ]) {
      await expectError(await fetch(origin + "/api/posts?" + query), 400, "VALIDATION_FAILED");
    }
    for (const slug of ["UPPERCASE", "with%20spaces", "bad--slug"]) {
      await expectError(await fetch(origin + "/api/posts/" + slug), 400, "VALIDATION_FAILED");
    }
    for (const [method, path] of [
      ["POST", "posts"],
      ["PATCH", "posts/a-draft"],
      ["DELETE", "posts/a-draft"],
      ["POST", "posts/a-draft/publish"],
    ]) {
      await expectError(await fetch(origin + "/api/" + path, { method }), 404, "NOT_FOUND");
    }
  });

  it("sanitizes a real PostgreSQL failure on a public read", async () => {
    await database.pool.query("ALTER TABLE posts RENAME TO posts_failure_fixture");
    try {
      using log = vi.spyOn(Logger.prototype, "error").mockImplementation(() => {});
      const response = await fetch(origin + "/api/posts");
      const raw = await response.clone().text();
      expect(raw).not.toMatch(/select|relation|postgresql:|posts_failure_fixture/i);
      const error = await expectError(response, 500, "INTERNAL_ERROR");
      expect(error.message).toBe("Internal error");
      expect(log).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          event: "http.exception",
          requestId: error.requestId,
          errorCategory: "database",
        }),
      );
    } finally {
      await database.pool.query("ALTER TABLE posts_failure_fixture RENAME TO posts");
    }
  });
});

async function race(id: string, ...actions: (() => Promise<unknown>)[]) {
  const gate = await database.pool.connect();
  let pending: Promise<PromiseSettledResult<unknown>[]> = Promise.resolve([]);
  try {
    await gate.query("BEGIN");
    await gate.query("SELECT id FROM posts WHERE id = $1 FOR UPDATE", [id]);
    pending = Promise.allSettled(actions.map((action) => action()));
    // Release the gate only after both real service transactions are waiting on PostgreSQL locks.
    await vi.waitFor(async () => {
      const { rows } = await database.pool.query<{ waiting: number }>(
        "SELECT count(*)::int AS waiting FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE '%for update'",
      );
      expect(rows[0].waiting).toBe(actions.length);
    });
  } finally {
    try {
      await gate.query("ROLLBACK");
    } finally {
      gate.release();
      await pending;
    }
  }
  return pending;
}

describe("competing mutations", () => {
  it("allows one publish and one unpublish for each revision", async () => {
    const draft = await service.createDraft(content);
    const publish = () => service.publishDraft(draft.id, draft.updatedAt);
    const result = await race(draft.id, publish, publish);
    expect(result.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect(result).toContainEqual({
      status: "rejected",
      reason: expect.objectContaining({ code: "POST_STATE_CONFLICT" }),
    });
    const published = await service.getById(draft.id);
    expect(published.status).toBe("published");
    const unpublish = () => service.unpublishPost(draft.id, published.updatedAt);
    const next = await race(draft.id, unpublish, unpublish);
    expect(next.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect(next).toContainEqual({
      status: "rejected",
      reason: expect.objectContaining({ code: "POST_STATE_CONFLICT" }),
    });
    expect(await service.getById(draft.id)).toMatchObject({ status: "draft", publishedAt: null });
  });

  it("prevents concurrent stale edits from overwriting each other", async () => {
    const draft = await service.createDraft(content);
    const outcomes = await race(
      draft.id,
      () => service.updateDraft(draft.id, { title: "First edit" }, draft.updatedAt),
      () => service.updateDraft(draft.id, { title: "Second edit" }, draft.updatedAt),
    );
    const winners = outcomes.filter((result) => result.status === "fulfilled");
    expect(winners).toHaveLength(1);
    expect(outcomes).toContainEqual({
      status: "rejected",
      reason: expect.objectContaining({ code: "POST_STATE_CONFLICT" }),
    });
    expect(await service.getById(draft.id)).toEqual(winners[0].value);
  });

  it("distinguishes a row deleted during an edit race from a stale revision", async () => {
    const draft = await service.createDraft(content);
    const [edit, deletion] = await race(
      draft.id,
      () => service.updateDraft(draft.id, { title: "Changed" }, draft.updatedAt),
      () => service.deleteDraft(draft.id, draft.updatedAt),
    );
    if (deletion.status === "fulfilled") {
      expect(edit).toMatchObject({ status: "rejected", reason: { code: "POST_NOT_FOUND" } });
      await expect(service.getById(draft.id)).rejects.toMatchObject({ code: "POST_NOT_FOUND" });
    } else {
      expect(edit.status).toBe("fulfilled");
      expect(deletion.reason).toMatchObject({ code: "POST_STATE_CONFLICT" });
      expect(await service.getById(draft.id)).toMatchObject({ title: "Changed", status: "draft" });
    }
  });

  it.each(["edit", "delete"] as const)("serializes %s against publication", async (action) => {
    const draft = await service.createDraft(content);
    const [publish, competing] = await race(
      draft.id,
      () => service.publishDraft(draft.id, draft.updatedAt),
      () =>
        action === "edit"
          ? service.updateDraft(draft.id, { title: "Changed" }, draft.updatedAt)
          : service.deleteDraft(draft.id, draft.updatedAt),
    );
    if (publish.status === "fulfilled") {
      expect(competing).toMatchObject({
        status: "rejected",
        reason: { code: "POST_STATE_CONFLICT" },
      });
      expect(await service.getById(draft.id)).toEqual(publish.value);
    } else if (action === "delete") {
      expect(competing.status).toBe("fulfilled");
      expect(publish.reason).toMatchObject({ code: "POST_NOT_FOUND" });
      await expect(service.getById(draft.id)).rejects.toMatchObject({ code: "POST_NOT_FOUND" });
    } else {
      expect(competing.status).toBe("fulfilled");
      expect(publish.reason).toMatchObject({ code: "POST_STATE_CONFLICT" });
      expect(await service.getById(draft.id)).toMatchObject({
        title: "Changed",
        status: "draft",
        publishedAt: null,
      });
    }
  });
});
