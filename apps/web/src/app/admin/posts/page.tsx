import { Suspense } from "react";
import { AdminFrame } from "@/components/admin/admin-frame";
import { AdminLink } from "@/components/admin/admin-link";
import { adminAction, AdminHeading, AdminReadError, AdminText } from "@/components/admin/admin-ui";
import { AdminPostList } from "@/components/admin/post-list";
import { readAdminPosts, requireAdmin } from "@/lib/admin-server";
import { readPagination } from "@/lib/pagination";

type Query = Record<string, string | string[] | undefined>;

async function AdminFeed({ query }: { query: Query }) {
  const parsed = readPagination(query);
  if (!parsed.success)
    return (
      <p role="alert">
        <AdminText name="invalidPage" />
      </p>
    );
  const result = await readAdminPosts(parsed.data);
  return result.ok ? <AdminPostList result={result.data} /> : <AdminReadError error={result} />;
}

export default async function AdminPostsPage({ searchParams }: { searchParams: Promise<Query> }) {
  const sessionError = await requireAdmin();
  if (sessionError) return <AdminReadError error={sessionError} />;
  return (
    <AdminFrame>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <AdminHeading name="posts" />
        <AdminLink className={adminAction} href="/admin/posts/new">
          <AdminText name="newPost" />
        </AdminLink>
      </div>
      <Suspense
        fallback={
          <p role="status">
            <AdminText name="loading" />
          </p>
        }
      >
        <AdminFeed query={await searchParams} />
      </Suspense>
    </AdminFrame>
  );
}
