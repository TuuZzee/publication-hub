"use client";

import { AdminLink } from "@/components/admin/admin-link";
import type { PostList } from "@publication-hub/contracts";
import { useTranslations } from "next-intl";
import { PublicationDate } from "@/components/reader-ui";
import { buttonStyles } from "@/components/ui/button";
import { lastPage, paginationHref } from "@/lib/pagination";
import { adminLink, StatusBadge } from "./admin-ui";

export function AdminPostList({ result }: { result: PostList }) {
  const t = useTranslations("admin");
  const reader = useTranslations("reader");
  const {
    data,
    pagination: { page, limit, total },
  } = result;
  const pages = lastPage(total, limit);
  const pageHref = (number: number) => paginationHref(number, limit, "/admin/posts");
  if (page > pages) {
    return (
      <div className="space-y-3">
        <p>{t("beyond")}</p>
        <AdminLink className={adminLink} href={pageHref(1)}>
          {t("back")}
        </AdminLink>
      </div>
    );
  }
  if (!data.length)
    return <p className="rounded-md border border-border bg-card p-5">{t("empty")}</p>;
  return (
    <>
      <ul className="divide-y divide-border rounded-md border border-border">
        {data.map((post) => (
          <li
            key={post.id}
            className="grid gap-2 p-4 md:grid-cols-[minmax(12rem,2fr)_minmax(5rem,1fr)_minmax(8rem,1fr)_minmax(8rem,1fr)] md:items-center md:gap-4"
          >
            <div>
              <AdminLink href={`/admin/posts/${post.id}`} className={adminLink}>
                {post.title}
              </AdminLink>
              <p className="text-sm text-muted-foreground">{post.slug}</p>
            </div>
            <StatusBadge status={post.status} />
            <div className="text-sm text-muted-foreground">
              <span className="block text-xs">{t("updated")}</span>
              <PublicationDate value={post.updatedAt} />
            </div>
            {post.publishedAt && (
              <div className="text-sm text-muted-foreground">
                <span className="block text-xs">{t("publishedAt")}</span>
                <PublicationDate value={post.publishedAt} />
              </div>
            )}
          </li>
        ))}
      </ul>
      {pages > 1 && (
        <nav aria-label={reader("pagination")} className="flex flex-wrap items-center gap-3">
          {page > 1 && (
            <AdminLink href={pageHref(page - 1)} className={buttonStyles}>
              {reader("previous")}
            </AdminLink>
          )}
          <span className="text-sm text-muted-foreground">
            {reader("position", { page, total: pages })}
          </span>
          {page < pages && (
            <AdminLink href={pageHref(page + 1)} className={buttonStyles}>
              {reader("next")}
            </AdminLink>
          )}
        </nav>
      )}
    </>
  );
}
