import { PostSchema, SessionStatusSchema } from "@publication-hub/contracts";
import { afterEach, expect, it, vi } from "vitest";
import { adminMessages } from "../i18n/admin-messages";
import { localizedApiError } from "../i18n/errors";
import { mutateAdminPost, signIn, signOut } from "./admin-client";
import {
  draftChanges,
  draftFields,
  parseDraftChanges,
  parseNewDraft,
  postActions,
} from "./admin-form";
import { readAdminResponse } from "./admin-response";

const csrfToken = "a".repeat(43);
const id = "fdb6a88d-3efc-47d8-b4ba-a1f7cb9d347b";
const stamp = "2026-12-08T23:30:00.000Z";
const post = PostSchema.parse({
  id,
  slug: "fixture-post",
  status: "draft",
  publishedAt: null,
  title: "Fixture",
  summary: "Summary",
  body: "First line\n\nSecond line",
  createdAt: stamp,
  updatedAt: stamp,
});
const session = {
  authenticated: true,
  administrator: { id, email: "admin@example.test" },
  csrfToken,
};

function mockFetch(...responses: Response[]) {
  const fetch = vi.fn<typeof globalThis.fetch>();
  for (const response of responses) fetch.mockResolvedValueOnce(response);
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

afterEach(() => vi.unstubAllGlobals());

it("validates login input and response without returning the CSRF token", async () => {
  const fetch = mockFetch(Response.json(session), Response.json({ authenticated: false }));
  expect(await signIn({ email: "invalid", password: "" })).toMatchObject({
    code: "VALIDATION_FAILED",
  });
  expect(fetch).not.toHaveBeenCalled();
  expect(await signIn({ email: " ADMIN@example.test ", password: "test-value" })).toEqual({
    ok: true,
    data: undefined,
  });
  expect(fetch).toHaveBeenCalledWith(
    "/api/auth/login",
    expect.objectContaining({
      method: "POST",
      headers: new Headers({
        "Content-Type": "application/json",
        "x-publication-hub-client": "web-browser",
      }),
      credentials: "same-origin",
      redirect: "error",
      cache: "no-store",
      body: JSON.stringify({ email: "admin@example.test", password: "test-value" }),
    }),
  );
  expect(await signIn({ email: "admin@example.test", password: "test-value" })).toMatchObject({
    code: "INTERNAL_ERROR",
  });
});

it("distinguishes a valid anonymous response from transport and malformed data failures", async () => {
  expect(
    await readAdminResponse(
      async () => Response.json({ authenticated: false }),
      200,
      SessionStatusSchema,
    ),
  ).toEqual({ ok: true, data: { authenticated: false } });
  const fetch = mockFetch(
    Response.json({ authenticated: false }),
    Response.json({ authenticated: true }),
  );
  expect(await signOut()).toMatchObject({ code: "AUTH_REQUIRED" });
  expect(await signOut()).toMatchObject({ code: "INTERNAL_ERROR" });
  fetch.mockRejectedValueOnce(new Error("private transport error"));
  expect(await signOut()).toEqual({ ok: false, code: "SERVICE_UNAVAILABLE" });
  expect(fetch.mock.calls.map(([url]) => url)).toEqual(Array(3).fill("/api/auth/session"));
});

it("validates create fields and builds a minimal PATCH including summary clearing", () => {
  const fields = draftFields(post);
  expect(parseNewDraft({ ...fields, slug: "Unsafe Slug" }).success).toBe(false);
  expect(parseNewDraft({ ...fields, summary: "" }).data).toMatchObject({ summary: null });
  expect(parseNewDraft({ ...fields, title: "🪴".repeat(160) }).success).toBe(true);
  expect(parseNewDraft({ ...fields, title: "🪴".repeat(161) }).success).toBe(false);
  const changes = draftChanges({ ...fields, summary: "", slug: "ignored" }, post);
  expect(changes).toEqual({ summary: null });
  expect(parseDraftChanges(changes).success).toBe(true);
  expect(parseDraftChanges({}).success).toBe(false);
});

it("sends the last-seen revision with the fresh CSRF token and does not retry a conflict", async () => {
  const fetch = mockFetch(
    Response.json(session),
    Response.json(
      {
        error: { code: "POST_STATE_CONFLICT", message: "private fixture", requestId: "request-1" },
      },
      { status: 409 },
    ),
  );
  expect(await mutateAdminPost(post, { kind: "save", changes: { summary: null } })).toEqual({
    ok: false,
    code: "POST_STATE_CONFLICT",
  });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch).toHaveBeenNthCalledWith(
    2,
    `/api/admin/posts/${id}`,
    expect.objectContaining({
      method: "PATCH",
      headers: new Headers({
        "X-CSRF-Token": csrfToken,
        "X-Expected-Updated-At": stamp,
        "Content-Type": "application/json",
        "x-publication-hub-client": "web-browser",
      }),
      body: '{"summary":null}',
    }),
  );
  expect(
    await mutateAdminPost({ id: "../../auth/login", updatedAt: stamp }, { kind: "delete" }),
  ).toMatchObject({ code: "VALIDATION_FAILED" });
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("accepts 204 without a body and rejects a malformed or mismatched success", async () => {
  mockFetch(
    Response.json(session),
    new Response(null, { status: 204 }),
    Response.json(session),
    Response.json({ ...post, id: "2a93c2d5-b620-47e0-bc2c-23b541384872" }),
    Response.json(session),
    Response.json({ status: "draft" }),
  );
  expect(await mutateAdminPost(post, { kind: "delete" })).toEqual({ ok: true, data: undefined });
  expect(
    await mutateAdminPost(post, { kind: "save", changes: { title: "Updated" } }),
  ).toMatchObject({ code: "INTERNAL_ERROR" });
  expect(await mutateAdminPost(post, { kind: "publish" })).toMatchObject({
    code: "INTERNAL_ERROR",
  });
});

it("keeps localized messages and post actions consistent with status and unsaved changes", () => {
  expect(postActions("draft", true)).toEqual({
    editable: true,
    publish: false,
    unpublish: false,
    delete: true,
  });
  expect(postActions("draft", false).publish).toBe(true);
  expect(postActions("published", false)).toEqual({
    editable: false,
    publish: false,
    unpublish: true,
    delete: false,
  });
  expect(Object.keys(adminMessages.en)).toEqual(Object.keys(adminMessages.ko));
  expect(Object.keys(adminMessages.en.confirm)).toEqual(Object.keys(adminMessages.ko.confirm));
  expect(localizedApiError("ko", "SLUG_CONFLICT")).toBe("이미 사용 중인 게시글 URL입니다.");
  expect(localizedApiError("en", "unknown")).toBe(localizedApiError("en", "INTERNAL_ERROR"));
});
