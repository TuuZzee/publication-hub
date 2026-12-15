import { ApiCredentialMetadataSchema } from "@publication-hub/contracts";
import type { apiCredentials } from "../database/schema.ts";

export function credentialMetadata(
  row: Pick<
    typeof apiCredentials.$inferSelect,
    "id" | "name" | "scope" | "createdAt" | "expiresAt" | "revokedAt"
  >,
  now: Date,
) {
  return ApiCredentialMetadataSchema.parse({
    id: row.id,
    name: row.name,
    scope: row.scope,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    revokedAt: row.revokedAt?.toISOString() ?? null,
    status: row.revokedAt ? "revoked" : row.expiresAt <= now ? "expired" : "active",
  });
}
