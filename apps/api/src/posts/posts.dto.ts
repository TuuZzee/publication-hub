import { PostListSchema, PostSchema, type Pagination } from "@publication-hub/contracts";
import { ApiError } from "../errors/api-error.ts";
import type { PostRecord, PostSummaryRecord } from "./posts.repository.ts";

function withIsoTimestamps<T extends PostSummaryRecord>(post: T) {
  return {
    ...post,
    createdAt: post.createdAt.toISOString(),
    updatedAt: post.updatedAt.toISOString(),
    publishedAt: post.publishedAt?.toISOString() ?? null,
  };
}

export function postDto(post: PostRecord) {
  const result = PostSchema.safeParse(withIsoTimestamps(post));
  if (!result.success) throw new ApiError("INTERNAL_ERROR");
  return result.data;
}

export function postListDto(
  items: PostSummaryRecord[],
  pagination: Pagination & { total: number },
) {
  const result = PostListSchema.safeParse({ data: items.map(withIsoTimestamps), pagination });
  if (!result.success) throw new ApiError("INTERNAL_ERROR");
  return result.data;
}
