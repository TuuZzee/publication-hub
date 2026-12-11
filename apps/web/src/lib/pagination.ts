import { PaginationQuerySchema } from "@publication-hub/contracts";

export function readPagination(query: Record<string, string | string[] | undefined>) {
  return PaginationQuerySchema.safeParse(query);
}

export function paginationHref(page: number, limit: number, path = "/") {
  const query = new URLSearchParams();
  if (page !== 1) query.set("page", String(page));
  if (limit !== 10) query.set("limit", String(limit));
  return query.size ? `${path}?${query}` : path;
}

export function lastPage(total: number, limit: number) {
  return Math.min(999_999_999, Math.max(1, Math.ceil(total / limit)));
}
