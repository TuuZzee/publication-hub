import "server-only";

import {
  ApiErrorResponseSchema,
  PostListSchema,
  PostSchema,
  PostSlugSchema,
  REQUEST_CLIENT_HEADER,
  type ApiErrorCode,
  type Pagination,
} from "@publication-hub/contracts";
import { apiInternalOrigin } from "./api-origin";

type ApiFailure =
  | { kind: "missing" }
  | { kind: "invalid-query" }
  | { kind: "unavailable"; code?: ApiErrorCode }
  | { kind: "invalid-response" };

type ApiResult<T> = { kind: "ok"; data: T } | ApiFailure;

async function read(
  path: `/api/posts${"" | `?${string}` | `/${string}`}`,
): Promise<ApiResult<unknown>> {
  let response: Response;
  let json: unknown;
  try {
    response = await fetch(new URL(path, apiInternalOrigin()), {
      cache: "no-store",
      redirect: "error",
      credentials: "omit",
      headers: { accept: "application/json", [REQUEST_CLIENT_HEADER]: "web-server" },
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    return { kind: "unavailable" };
  }
  try {
    json = await response.json();
  } catch {
    return { kind: "invalid-response" };
  }
  if (response.ok) return { kind: "ok", data: json };

  const parsed = ApiErrorResponseSchema.safeParse(json);
  if (!parsed.success) return { kind: "invalid-response" };
  const { code } = parsed.data.error;
  if (response.status === 404 && code === "POST_NOT_FOUND") return { kind: "missing" };
  if (response.status === 400 && code === "VALIDATION_FAILED") return { kind: "invalid-query" };
  if (response.status >= 500 || response.status === 429) return { kind: "unavailable", code };
  return { kind: "invalid-response" };
}

export async function readPublishedPosts({ page, limit }: Pagination) {
  const query = new URLSearchParams({ page: String(page), limit: String(limit) });
  const result = await read(`/api/posts?${query}`);
  if (result.kind !== "ok") return result;
  const parsed = PostListSchema.safeParse(result.data);
  if (
    !parsed.success ||
    parsed.data.pagination.page !== page ||
    parsed.data.pagination.limit !== limit ||
    parsed.data.data.length !==
      Math.min(limit, Math.max(0, parsed.data.pagination.total - (page - 1) * limit))
  )
    return { kind: "invalid-response" } as const;

  const data = parsed.data.data.filter((post) => post.status === "published");
  if (data.length !== parsed.data.data.length) return { kind: "invalid-response" } as const;
  return { kind: "ok", data: { ...parsed.data, data } } as const;
}

export async function readPublishedPost(slug: string) {
  if (!PostSlugSchema.safeParse(slug).success) return { kind: "missing" } as const;
  const result = await read(`/api/posts/${encodeURIComponent(slug)}`);
  if (result.kind !== "ok") return result;
  const parsed = PostSchema.safeParse(result.data);
  if (!parsed.success || parsed.data.status !== "published" || parsed.data.slug !== slug) {
    return { kind: "invalid-response" } as const;
  }
  return { kind: "ok", data: parsed.data } as const;
}
