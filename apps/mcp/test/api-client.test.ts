import { afterEach, expect, it, vi } from "vitest";
import { PublishingApi } from "../src/api-client.js";
import { article, draft, draftInput, list } from "./fixtures.js";

const origin = "https://example.test";
const marker = "private-fixture-token";
const signal = new AbortController().signal;
const api = new PublishingApi({ origin, apiKey: marker });
const mockFetch = () => {
  const fetch = vi.fn<typeof globalThis.fetch>();
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

afterEach(() => vi.unstubAllGlobals());

it("constructs fixed REST paths and uses Bearer authentication only for draft creation", async () => {
  const fetch = mockFetch()
    .mockResolvedValueOnce(Response.json(list))
    .mockResolvedValueOnce(Response.json(article))
    .mockResolvedValueOnce(Response.json(draft, { status: 201 }));
  await expect(api.listPosts({ page: 999_999_999, limit: 50 }, signal)).resolves.toEqual(list);
  await expect(api.getPost("public-article", signal)).resolves.toEqual(article);
  await expect(api.createDraft(draftInput, signal)).resolves.toEqual(draft);
  expect(fetch.mock.calls.map(([url, init]) => [url, init?.method])).toEqual([
    [origin + "/api/posts?page=999999999&limit=50", "GET"],
    [origin + "/api/posts/public-article", "GET"],
    [origin + "/api/integrations/drafts", "POST"],
  ]);
  for (const [, init] of fetch.mock.calls) {
    expect(init).toMatchObject({ redirect: "manual", credentials: "omit", cache: "no-store" });
    const headers = new Headers(init?.headers);
    expect(headers.get("accept")).toBe("application/json");
    expect(headers.get("x-publication-hub-client")).toBe("mcp");
    expect(headers.has("cookie")).toBe(false);
    if (init?.method === "POST") {
      expect(headers.get("authorization") === `Bearer ${marker}`).toBe(true);
      expect(headers.get("content-type")).toBe("application/json");
      expect(init.body).toBe(JSON.stringify(draftInput));
    } else {
      expect(headers.has("authorization")).toBe(false);
      expect(headers.has("content-type")).toBe(false);
    }
  }
});

it("rejects redirects and never retries an uncertain draft write", async () => {
  const fetch = mockFetch().mockResolvedValueOnce(
    new Response(null, { status: 307, headers: { location: "https://another.example.test/" } }),
  );
  await expect(api.createDraft(draftInput, signal)).rejects.toThrow(
    /INVALID_API_RESPONSE.*may have been saved/,
  );
  expect(fetch).toHaveBeenCalledTimes(1);
  fetch.mockRejectedValueOnce(new Error(`connection string and header ${marker}`));
  await expect(api.createDraft(draftInput, signal)).rejects.toThrow(
    /^API_UNREACHABLE: Could not reach the configured Publishing Hub web origin\. The draft may have been saved\. Check its slug in the administrator interface before retrying\.$/,
  );
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("reports a bounded timeout and passes cancellation to an in-flight HTTP operation", async () => {
  const fetch = mockFetch().mockImplementation(
    async (_url, options) =>
      new Promise((_resolve, reject) =>
        options?.signal?.addEventListener("abort", () => reject(options.signal?.reason), {
          once: true,
        }),
      ),
  );
  const shortTimeout = new PublishingApi({ origin, apiKey: marker }, 10);
  await expect(shortTimeout.getPost(article.slug, signal)).rejects.toMatchObject({
    code: "API_TIMEOUT",
  });
  const cancelled = new AbortController();
  const call = api.getPost(article.slug, cancelled.signal);
  cancelled.abort();
  await expect(call).rejects.toMatchObject({ code: "API_UNREACHABLE" });
  expect(fetch.mock.calls[1][1]?.signal?.aborted).toBe(true);
});

it("keeps only recognized upstream codes and redacts all upstream error details", async () => {
  const fetch = mockFetch();
  for (const [code, status] of [
    ["SLUG_CONFLICT", 409],
    ["INVALID_API_KEY", 401],
    ["INSUFFICIENT_SCOPE", 403],
    ["RATE_LIMITED", 429],
    ["SERVICE_UNAVAILABLE", 503],
    ["INTERNAL_ERROR", 500],
    ["UNKNOWN_UPSTREAM_ERROR", 500],
  ] as const) {
    fetch.mockResolvedValueOnce(
      Response.json(
        {
          error: { code, message: marker, requestId: marker },
        },
        { status },
      ),
    );
    const outcome = await api.createDraft(draftInput, signal).catch((error: Error) => error);
    expect(outcome instanceof Error).toBe(true);
    if (!(outcome instanceof Error)) throw new Error("Expected an MCP tool error.");
    expect(outcome.message).toMatch(
      new RegExp(`^${code === "UNKNOWN_UPSTREAM_ERROR" ? "INVALID_API_RESPONSE" : code}:`),
    );
    expect(outcome.message.includes(marker)).toBe(false);
  }
});

it("rejects invalid JSON, content types, statuses, private responses and mismatched slugs", async () => {
  const fetch = mockFetch();
  for (const response of [
    new Response("bad json", { headers: { "content-type": "application/json" } }),
    new Response(JSON.stringify(article)),
    Response.json(article, { status: 202 }),
    Response.json(draft),
    Response.json({ ...article, slug: "wrong-slug" }),
    Response.json({ ...article, title: "" }),
    Response.json({ ...article, adminField: marker }),
  ]) {
    fetch.mockResolvedValueOnce(response);
    await expect(api.getPost(article.slug, signal)).rejects.toMatchObject({
      code: "INVALID_API_RESPONSE",
    });
  }
  fetch.mockResolvedValueOnce(Response.json(article, { status: 201 }));
  await expect(api.createDraft(draftInput, signal)).rejects.toThrow(
    /INVALID_API_RESPONSE.*may have been saved/,
  );
});

it("rejects large response headers and cancels a large streamed response", async () => {
  const cancel = vi.fn();
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(1024 * 1024));
      controller.enqueue(new Uint8Array(1));
    },
    cancel,
  });
  mockFetch()
    .mockResolvedValueOnce(
      new Response(stream, { headers: { "content-type": "application/json" } }),
    )
    .mockResolvedValueOnce(Response.json(article, { headers: { "content-length": "1048577" } }));
  for (const _attempt of [1, 2]) {
    await expect(api.getPost(article.slug, signal)).rejects.toMatchObject({
      code: "INVALID_API_RESPONSE",
    });
    expect(cancel).toHaveBeenCalledTimes(1);
  }
});
