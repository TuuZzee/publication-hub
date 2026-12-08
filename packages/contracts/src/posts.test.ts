import { describe, expect, expectTypeOf, it } from "vitest";
import {
  AdminUserSchema,
  CreateDraftSchema,
  PaginationMetadataSchema,
  PaginationQuerySchema,
  PostListSchema,
  PostSchema,
  UpdateDraftSchema,
  type CreateDraft,
  type Pagination,
  type Post,
} from "./index.js";

const draft = { title: "First post", slug: "first-post-2", body: "# Welcome\n" };
const id = "63ae20af-1e25-474a-99a9-389591070a91";
const date = "2026-12-08T10:15:00.000Z";
const post = {
  ...draft,
  id,
  summary: null,
  status: "draft",
  createdAt: date,
  updatedAt: date,
  publishedAt: null,
} as const;

describe("draft inputs", () => {
  it("preserves Markdown and distinguishes an omitted summary and an explicit clear", () => {
    const created = CreateDraftSchema.parse(draft);
    expectTypeOf(created).toEqualTypeOf<CreateDraft>();
    expect(created).toEqual(draft);
    expect(CreateDraftSchema.parse({ ...draft, summary: null }).summary).toBeNull();
    expect(UpdateDraftSchema.parse({ summary: null })).toEqual({ summary: null });
    expect(UpdateDraftSchema.parse({ body: draft.body })).toEqual({ body: draft.body });
    expect(UpdateDraftSchema.safeParse({}).success).toBe(false);
  });

  it.each(["Slug", "bad_slug", "two words", "-a", "a-", "a--b", "é", "a\n", "a".repeat(81)])(
    "rejects a noncanonical slug %j",
    (slug) => {
      expect(CreateDraftSchema.safeParse({ ...draft, slug }).success).toBe(false);
    },
  );

  it("counts code points and enforces every length boundary", () => {
    for (const [field, limit] of [
      ["title", 160],
      ["body", 50_000],
      ["summary", 300],
      ["slug", 80],
    ] as const) {
      const value = field === "slug" ? "a" : "📚";
      expect(CreateDraftSchema.safeParse({ ...draft, [field]: value.repeat(limit) }).success).toBe(
        true,
      );
      expect(
        CreateDraftSchema.safeParse({ ...draft, [field]: value.repeat(limit + 1) }).success,
      ).toBe(false);
    }
    for (const field of ["title", "body", "slug"]) {
      expect(CreateDraftSchema.safeParse({ ...draft, [field]: " " }).success).toBe(false);
      expect(CreateDraftSchema.safeParse({ ...draft, [field]: null }).success).toBe(false);
    }
  });

  it.each(["id", "status", "publishedAt", "createdAt", "updatedAt", "unknown"])(
    "rejects privileged or unknown %s on writes",
    (field) => {
      expect(CreateDraftSchema.safeParse({ ...draft, [field]: "provided" }).success).toBe(false);
      expect(UpdateDraftSchema.safeParse({ title: "Changed", [field]: "provided" }).success).toBe(
        false,
      );
    },
  );

  it("rejects slug updates", () => {
    expect(UpdateDraftSchema.safeParse({ title: "Changed", slug: draft.slug }).success).toBe(false);
  });
});

describe("post and administrator responses", () => {
  it("requires a UUID, canonical UTC timestamps, a nullable summary and consistent status", () => {
    const parsed = PostSchema.parse(post);
    expectTypeOf(parsed).toEqualTypeOf<Post>();
    expect(parsed).toEqual(post);
    expect(PostSchema.safeParse({ ...post, status: "published", publishedAt: date }).success).toBe(
      true,
    );
    for (const patch of [
      { id: "not-a-uuid" },
      { createdAt: "2026-12-08" },
      { updatedAt: "2026-12-08T19:15:00.000+09:00" },
      { summary: undefined },
      { status: "published" },
      { publishedAt: date },
      { unexpected: true },
    ]) {
      expect(PostSchema.safeParse({ ...post, ...patch }).success).toBe(false);
    }
    const { body, ...item } = post;
    expect(
      PostListSchema.parse({ data: [item], pagination: { page: 1, limit: 10, total: 1 } }).data,
    ).toEqual([item]);
    expect(
      PostListSchema.safeParse({
        data: [{ ...item, body }],
        pagination: { page: 1, limit: 10, total: 1 },
      }).success,
    ).toBe(false);
  });

  it("rejects a password hash or an unnormalized email in the public-safe administrator DTO", () => {
    expect(AdminUserSchema.parse({ id, email: "admin@example.test" })).toEqual({
      id,
      email: "admin@example.test",
    });
    expect(AdminUserSchema.safeParse({ id, email: "Admin@example.test" }).success).toBe(false);
    expect(
      AdminUserSchema.safeParse({ id, email: "admin@example.test", passwordHash: "fixture" })
        .success,
    ).toBe(false);
  });
});

describe("pagination", () => {
  it("defaults absent query fields and parses the upper bounds as numbers", () => {
    const decoded = PaginationQuerySchema.parse({ page: "999999999", limit: "50" });
    expectTypeOf(decoded).toEqualTypeOf<Pagination>();
    expect(decoded).toEqual({ page: 999_999_999, limit: 50 });
    expect(PaginationQuerySchema.parse({})).toEqual({ page: 1, limit: 10 });
    expect(PaginationMetadataSchema.safeParse({ page: 1, limit: 10, total: 0 }).success).toBe(true);
    expect(PaginationMetadataSchema.safeParse({ page: 1, limit: 10, total: -1 }).success).toBe(
      false,
    );
  });

  it.each(
    [null, "", " 1", "01", "+1", "0", "-1", "3.5", "1e1", "51", ["2", "3"], 2].map((limit) => ({
      limit,
    })),
  )("rejects malformed or out-of-range limits %j", ({ limit }) => {
    expect(PaginationQuerySchema.safeParse({ limit }).success).toBe(false);
  });
  it("rejects oversized pages and unrecognized query parameters", () => {
    expect(PaginationQuerySchema.safeParse({ page: "1000000000" }).success).toBe(false);
    expect(PaginationQuerySchema.safeParse({ sort: "recent" }).success).toBe(false);
  });
});
