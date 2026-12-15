import "server-only";

import {
  ApiCredentialListSchema,
  PostListSchema,
  PostSchema,
  SessionStatusSchema,
  type Pagination,
} from "@publication-hub/contracts";
import { redirect } from "next/navigation";
import { adminFailure, readAdminResponse } from "./admin-response";
import { readApiWithSession } from "./server-api";

export function readAdminSession() {
  return readAdminResponse(() => readApiWithSession("/api/auth/session"), 200, SessionStatusSchema);
}

export async function requireAdmin() {
  const session = await readAdminSession();
  if (
    (!session.ok && session.code === "AUTH_REQUIRED") ||
    (session.ok && !session.data.authenticated)
  ) {
    redirect("/admin/login");
  }
  return session.ok ? null : session;
}

export async function readAdminPosts({ page, limit }: Pagination) {
  const query = new URLSearchParams({ page: String(page), limit: String(limit) });
  const result = await readAdminResponse(
    () => readApiWithSession(`/api/admin/posts?${query}`),
    200,
    PostListSchema,
  );
  if (
    result.ok &&
    (result.data.pagination.page !== page || result.data.pagination.limit !== limit)
  ) {
    return adminFailure("INTERNAL_ERROR");
  }
  if (!result.ok && result.code === "AUTH_REQUIRED") redirect("/admin/login");
  return result;
}

export async function readAdminPost(id: string) {
  const result = await readAdminResponse(
    () => readApiWithSession(`/api/admin/posts/${encodeURIComponent(id)}`),
    200,
    PostSchema,
  );
  if (result.ok && result.data.id.toLowerCase() !== id.toLowerCase())
    return adminFailure("INTERNAL_ERROR");
  if (!result.ok && result.code === "AUTH_REQUIRED") redirect("/admin/login");
  return result;
}

export async function readAdminCredentials({ page, limit }: Pagination) {
  const query = new URLSearchParams({ page: String(page), limit: String(limit) });
  const result = await readAdminResponse(
    () => readApiWithSession(`/api/admin/integrations/credentials?${query}`),
    200,
    ApiCredentialListSchema,
  );
  if (!result.ok && result.code === "AUTH_REQUIRED") redirect("/admin/login");
  return result;
}
