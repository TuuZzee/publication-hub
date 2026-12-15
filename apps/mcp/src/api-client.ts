import {
  ApiErrorResponseSchema,
  DraftPostSchema,
  PostListSchema,
  PublishedPostSchema,
  REQUEST_CLIENT_HEADER,
  type CreateDraft,
  type Pagination,
} from "@publication-hub/contracts";
import { z, type ZodType } from "zod";
import type { McpConfig } from "./config.js";
import { McpToolError } from "./errors.js";

const responseLimit = 1024 * 1024;

export const PublishedPostListSchema = PostListSchema.extend({
  data: z.array(PublishedPostSchema.omit({ body: true })),
});

async function readJson(response: Response): Promise<unknown> {
  const body = response.body;
  if (!body) throw new SyntaxError();
  if (
    response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
      "application/json" ||
    Number(response.headers.get("content-length")) > responseLimit
  ) {
    await body.cancel();
    throw new SyntaxError();
  }

  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let text = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return JSON.parse(text + decoder.decode());
      size += value.byteLength;
      if (size > responseLimit) throw new SyntaxError();
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel().finally(() => reader.releaseLock());
  }
}

export class PublishingApi {
  constructor(
    private readonly config: McpConfig,
    private readonly timeoutMs = 10_000,
  ) {}

  listPosts({ page, limit }: Pagination, signal: AbortSignal) {
    const query = new URLSearchParams({ page: String(page), limit: String(limit) });
    return this.request(`/api/posts?${query}`, PublishedPostListSchema, signal);
  }

  async getPost(slug: string, signal: AbortSignal) {
    const post = await this.request(
      `/api/posts/${encodeURIComponent(slug)}`,
      PublishedPostSchema,
      signal,
    );
    if (post.slug !== slug) throw new McpToolError("INVALID_API_RESPONSE");
    return post;
  }

  async createDraft(draft: CreateDraft, signal: AbortSignal) {
    const key = this.config.apiKey;
    if (!key) throw new McpToolError("INVALID_API_KEY");
    if (!/^[A-Za-z0-9_-]+$/.test(key)) throw new McpToolError("INVALID_API_KEY");
    const post = await this.request("/api/integrations/drafts", DraftPostSchema, signal, {
      draft,
      key,
    });
    if (post.slug !== draft.slug) throw new McpToolError("INVALID_API_RESPONSE", true);
    return post;
  }

  private async request<T>(
    path: string,
    schema: ZodType<T>,
    signal: AbortSignal,
    mutation?: { draft: CreateDraft; key: string },
  ): Promise<T> {
    const timeout = AbortSignal.timeout(this.timeoutMs);
    const headers: Record<string, string> = {
      accept: "application/json",
      [REQUEST_CLIENT_HEADER]: "mcp",
    };
    if (mutation) {
      headers.authorization = `Bearer ${mutation.key}`;
      headers["content-type"] = "application/json";
    }
    let response: Response;
    try {
      response = await fetch(this.config.origin + path, {
        method: mutation ? "POST" : "GET",
        headers,
        body: mutation ? JSON.stringify(mutation.draft) : undefined,
        credentials: "omit",
        redirect: "manual",
        cache: "no-store",
        signal: AbortSignal.any([signal, timeout]),
      });
    } catch {
      throw new McpToolError(
        timeout.aborted ? "API_TIMEOUT" : "API_UNREACHABLE",
        Boolean(mutation),
      );
    }
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel().catch(() => {});
      throw new McpToolError("INVALID_API_RESPONSE", Boolean(mutation));
    }
    let json: unknown;
    try {
      json = await readJson(response);
    } catch {
      throw new McpToolError(
        timeout.aborted ? "API_TIMEOUT" : "INVALID_API_RESPONSE",
        Boolean(mutation),
      );
    }
    if (!response.ok) {
      const parsed = ApiErrorResponseSchema.safeParse(json);
      throw new McpToolError(
        parsed.success ? parsed.data.error.code : "INVALID_API_RESPONSE",
        Boolean(mutation && (!parsed.success || response.status >= 500)),
      );
    }
    const result = schema.safeParse(json);
    if (response.status !== (mutation ? 201 : 200) || !result.success) {
      throw new McpToolError("INVALID_API_RESPONSE", Boolean(mutation));
    }
    return result.data;
  }
}
