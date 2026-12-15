import { z } from "zod";
import { PaginationMetadataSchema, PostTimestampSchema } from "./posts.js";

export const draftCreationScope = "posts:draft:create";
export const maximumCredentialDays = 365;

const credentialName = z.string().min(1).max(80).regex(/\S/);
export const ApiCredentialIdSchema = z.uuid();
export const CreateApiCredentialSchema = z.strictObject({
  name: z.string().trim().min(1).max(80),
  expiresInDays: z.number().int().min(1).max(maximumCredentialDays),
});
export type CreateApiCredential = z.infer<typeof CreateApiCredentialSchema>;

export const ApiCredentialMetadataSchema = z.strictObject({
  id: ApiCredentialIdSchema,
  name: credentialName.nullable(),
  scope: z.literal(draftCreationScope),
  status: z.enum(["active", "expired", "revoked"]),
  createdAt: PostTimestampSchema,
  expiresAt: PostTimestampSchema,
  revokedAt: PostTimestampSchema.nullable(),
});
export const ApiCredentialListSchema = z.strictObject({
  data: z.array(ApiCredentialMetadataSchema),
  pagination: PaginationMetadataSchema,
});
export const DraftTokenSchema = z
  .string()
  .length(47)
  .regex(/^phd_[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/);
export const IssuedApiCredentialSchema = z.strictObject({
  credential: ApiCredentialMetadataSchema,
  token: DraftTokenSchema,
});
export type ApiCredentialMetadata = z.infer<typeof ApiCredentialMetadataSchema>;
export type ApiCredentialList = z.infer<typeof ApiCredentialListSchema>;
