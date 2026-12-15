import { afterEach, expect, it, vi } from "vitest";
import { readPublishedPost, readPublishedPosts } from "./public-api";

vi.mock("server-only", () => ({}));

const stamp = "2026-12-08T23:30:00.000Z";
const { body, ...summary } = {
  id: "fdb6a88d-3efc-47d8-b4ba-a1f7cb9d347b",
  title: "Public post",
  slug: "public-post",
  summary: null,
  status: "published",
  createdAt: stamp,
  updatedAt: stamp,
  publishedAt: stamp,
  body: "# Body",
};
const pagination = { page: 1, limit: 10, total: 1 };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function mockFetch(response?: Response) {
  vi.stubEnv("API_INTERNAL_ORIGIN", "https://internal.example.test");
  const fetch = vi.fn();
  if (response) fetch.mockResolvedValue(response);
  else fetch.mockRejectedValue(new Error("private transport failure"));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

it("fetches validated anonymous summaries with no storage or redirects", async () => {
  const data = { data: [summary], pagination };
  const fetch = mockFetch(Response.json(data));
  expect(await readPublishedPosts({ page: 1, limit: 10 })).toEqual({ kind: "ok", data });
  expect(fetch).toHaveBeenCalledWith(
    new URL("https://internal.example.test/api/posts?page=1&limit=10"),
    expect.objectContaining({
      cache: "no-store",
      redirect: "error",
      credentials: "omit",
      headers: { accept: "application/json", "x-publication-hub-client": "web-server" },
    }),
  );
});

it.each([
  { data: [{ ...summary, status: "draft", publishedAt: null }], pagination },
  { data: [summary], pagination: { ...pagination, page: 2 } },
  { data: [], pagination },
  { data: [summary], pagination: { ...pagination, total: 0 } },
])("rejects inconsistent, malformed, or nonpublic lists", async (response) => {
  mockFetch(Response.json(response));
  expect(await readPublishedPosts({ page: 1, limit: 10 })).toEqual({ kind: "invalid-response" });
});

it("returns a validated article and rejects unsafe slugs without fetching", async () => {
  const post = { ...summary, body };
  const fetch = mockFetch(Response.json(post));
  expect(await readPublishedPost("../secret")).toEqual({ kind: "missing" });
  expect(fetch).not.toHaveBeenCalled();
  expect(await readPublishedPost("public-post")).toEqual({ kind: "ok", data: post });
  expect(fetch.mock.calls[0][0]).toEqual(
    new URL("https://internal.example.test/api/posts/public-post"),
  );
});

it("rejects draft detail responses and mismatched slugs", async () => {
  const fetch = mockFetch(Response.json({ ...summary, body, status: "draft", publishedAt: null }));
  expect(await readPublishedPost("public-post")).toEqual({ kind: "invalid-response" });
  fetch.mockResolvedValueOnce(Response.json({ ...summary, body, slug: "other-post" }));
  expect(await readPublishedPost("public-post")).toEqual({ kind: "invalid-response" });
});

it.each([
  [404, "POST_NOT_FOUND", { kind: "missing" }],
  [404, "NOT_FOUND", { kind: "invalid-response" }],
  [400, "VALIDATION_FAILED", { kind: "invalid-query" }],
  [503, "SERVICE_UNAVAILABLE", { kind: "unavailable", code: "SERVICE_UNAVAILABLE" }],
])("classifies HTTP %d with API code %s", async (status, code, expected) => {
  mockFetch(
    Response.json(
      { error: { code, message: "private message", requestId: summary.id } },
      { status },
    ),
  );
  expect(await readPublishedPost("public-post")).toEqual(expected);
});

it("returns safe failure categories when the transport or response fails", async () => {
  const fetch = mockFetch();
  expect(await readPublishedPost("public-post")).toEqual({ kind: "unavailable" });
  fetch.mockResolvedValueOnce(new Response("bad JSON"));
  expect(await readPublishedPost("public-post")).toEqual({ kind: "invalid-response" });
  fetch.mockResolvedValueOnce(
    Response.json({ error: { code: "POST_NOT_FOUND" } }, { status: 404 }),
  );
  expect(await readPublishedPost("public-post")).toEqual({ kind: "invalid-response" });
});
