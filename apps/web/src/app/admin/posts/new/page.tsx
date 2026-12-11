import { AdminFrame } from "@/components/admin/admin-frame";
import { AdminReadError } from "@/components/admin/admin-ui";
import { PostEditor } from "@/components/admin/post-editor";
import { requireAdmin } from "@/lib/admin-server";

export default async function NewAdminPostPage() {
  const sessionError = await requireAdmin();
  if (sessionError) return <AdminReadError error={sessionError} />;
  return (
    <AdminFrame>
      <PostEditor />
    </AdminFrame>
  );
}
