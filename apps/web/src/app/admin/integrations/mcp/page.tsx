import { AdminFrame } from "@/components/admin/admin-frame";
import { McpIntegrations } from "@/components/admin/integrations/mcp-integrations";
import { AdminReadError, AdminText } from "@/components/admin/admin-ui";
import { readAdminCredentials, requireAdmin } from "@/lib/admin-server";
import { readPagination } from "@/lib/pagination";

type Query = Record<string, string | string[] | undefined>;

export default async function McpPage({ searchParams }: { searchParams: Promise<Query> }) {
  const sessionError = await requireAdmin();
  if (sessionError) return <AdminReadError error={sessionError} />;

  const parsed = readPagination(await searchParams);
  if (!parsed.success) {
    return (
      <AdminFrame>
        <p role="alert">
          <AdminText name="invalidPage" />
        </p>
      </AdminFrame>
    );
  }
  const result = await readAdminCredentials(parsed.data);
  return (
    <AdminFrame>
      <McpIntegrations initial={result} pagination={parsed.data} />
    </AdminFrame>
  );
}
