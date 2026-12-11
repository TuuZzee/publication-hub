import { PostIdSchema } from "@publication-hub/contracts";
import { AdminFrame } from "@/components/admin/admin-frame";
import { AdminHeading, AdminReadError } from "@/components/admin/admin-ui";
import { PostEditor } from "@/components/admin/post-editor";
import { adminFailure } from "@/lib/admin-response";
import { readAdminPost, requireAdmin } from "@/lib/admin-server";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string | string[] }>;
};

export default async function AdminPostPage({ params, searchParams }: Props) {
  const sessionError = await requireAdmin();
  if (sessionError) return <AdminReadError error={sessionError} />;
  const id = PostIdSchema.safeParse((await params).id);
  const result = id.success ? await readAdminPost(id.data) : adminFailure("POST_NOT_FOUND");
  const created = (await searchParams).created === "1";
  return (
    <AdminFrame>
      {result.ok ? (
        <PostEditor initialPost={result.data} created={created && result.data.status === "draft"} />
      ) : (
        <div className="space-y-4">
          {result.code === "POST_NOT_FOUND" && <AdminHeading name="missing" />}
          <AdminReadError error={result} />
        </div>
      )}
    </AdminFrame>
  );
}
