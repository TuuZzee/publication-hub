import { redirect } from "next/navigation";
import { AdminHeading, AdminReadError } from "@/components/admin/admin-ui";
import { LoginForm } from "@/components/admin/login-form";
import { readAdminSession } from "@/lib/admin-server";

export default async function AdminLoginPage() {
  const session = await readAdminSession();
  if (session.ok && session.data.authenticated) redirect("/admin/posts");
  return (
    <section className="mx-auto max-w-md space-y-6 rounded-md border border-border bg-card p-6 sm:p-8">
      <AdminHeading name="login" />
      {session.ok || session.code === "AUTH_REQUIRED" ? (
        <LoginForm />
      ) : (
        <AdminReadError error={session} />
      )}
    </section>
  );
}
