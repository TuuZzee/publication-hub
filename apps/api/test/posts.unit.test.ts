import { beforeEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import { DatabaseService } from "../src/database/database.module.ts";
import { postDto, postListDto } from "../src/posts/posts.dto.ts";
import {
  PostsRepository,
  type PostRecord,
  type PostsTransaction,
} from "../src/posts/posts.repository.ts";
import { PostsService } from "../src/posts/posts.service.ts";

const content = {
  title: "A draft",
  slug: "a-draft",
  body: "# Exact Markdown\n",
  summary: "Summary",
};
const current = new Date("2026-12-08T01:02:03.004Z");
const id = "ae6c10fc-85bf-4ee4-876e-9daafd4665f8";
const draft: PostRecord = {
  ...content,
  id,
  createdAt: current,
  updatedAt: current,
  status: "draft",
  publishedAt: null,
};
const expected = current.toISOString();

describe("post DTOs", () => {
  it("serializes timestamps in UTC and retains the Markdown on detail only", () => {
    expect(postDto(draft)).toEqual({ ...draft, createdAt: expected, updatedAt: expected });
    const { body, ...fields } = draft;
    const item = { ...fields, status: "published" as const, publishedAt: current };
    expect(postListDto([item], { page: 1, limit: 10, total: 1 })).toEqual({
      data: [{ ...item, createdAt: expected, updatedAt: expected, publishedAt: expected }],
      pagination: { page: 1, limit: 10, total: 1 },
    });
    // Extraneous persistence fields cannot be returned by the mapping boundary.
    const unsafe = { ...item, body };
    expect(() => postListDto([unsafe], { page: 1, limit: 10, total: 1 })).toThrow(
      expect.objectContaining({ code: "INTERNAL_ERROR" }),
    );
  });
});

describe("post lifecycle validation", () => {
  let repository: PostsRepository;
  let service: PostsService;
  const tx = {} as PostsTransaction;

  beforeEach(() => {
    repository = new PostsRepository(new DatabaseService());
    service = new PostsService(repository);
  });

  it("forwards only a valid draft payload and reports a duplicate slug", async () => {
    const insert = vi.spyOn(repository, "insertDraft").mockResolvedValue(draft);
    await expect(service.createDraft({ ...content, status: "published" })).rejects.toBeInstanceOf(
      ZodError,
    );
    await expect(service.createDraft({ ...content, slug: "UNCANONICAL" })).rejects.toBeInstanceOf(
      ZodError,
    );
    expect(insert).not.toHaveBeenCalled();
    expect(await service.createDraft(content)).toMatchObject({
      status: "draft",
      publishedAt: null,
    });
    expect(insert).toHaveBeenCalledExactlyOnceWith(content);
    insert.mockResolvedValue(undefined);
    await expect(service.createDraft(content)).rejects.toMatchObject({ code: "SLUG_CONFLICT" });
  });

  it("allows explicit summary clearing and rejects slug changes before acquiring a lock", async () => {
    const locked = vi
      .spyOn(repository, "withLockedPost")
      .mockImplementation((_id, action) => action(draft, tx));
    const update = vi
      .spyOn(repository, "updateDraft")
      .mockResolvedValue({ ...draft, summary: null });
    await expect(service.updateDraft(id, { slug: "other" }, expected)).rejects.toBeInstanceOf(
      ZodError,
    );
    expect(locked).not.toHaveBeenCalled();
    expect((await service.updateDraft(id, { summary: null }, expected)).summary).toBeNull();
    expect(update).toHaveBeenCalledWith(tx, id, { summary: null });
  });

  it("rejects stale revisions, missing rows, and published edits or deletes", async () => {
    const locked = vi.spyOn(repository, "withLockedPost");
    locked.mockImplementation((_id, action) => action(draft, tx));
    const stale = "2026-12-07T01:02:03.004Z";
    await expect(service.updateDraft(id, { title: "Edit" }, stale)).rejects.toMatchObject({
      code: "POST_STATE_CONFLICT",
    });
    locked.mockImplementation((_id, action) =>
      action({ ...draft, status: "published", publishedAt: current }, tx),
    );
    await expect(service.updateDraft(id, { title: "Edit" }, expected)).rejects.toMatchObject({
      code: "POST_STATE_CONFLICT",
    });
    await expect(service.deleteDraft(id, expected)).rejects.toMatchObject({
      code: "POST_STATE_CONFLICT",
    });
    locked.mockImplementation((_id, action) => action(undefined, tx));
    await expect(service.deleteDraft(id, expected)).rejects.toMatchObject({
      code: "POST_NOT_FOUND",
    });
  });
});
