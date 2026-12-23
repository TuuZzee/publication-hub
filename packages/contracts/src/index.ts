import { z } from "zod";

export const REQUEST_CLIENT_HEADER = "x-publication-hub-client";
export const RequestClientSchema = z.enum(["web-browser", "web-server", "mcp"]);

export const API_ERROR_CODES = [
  "VALIDATION_FAILED",
  "REQUEST_REJECTED",
  "AUTH_REQUIRED",
  "INVALID_CREDENTIALS",
  "INVALID_API_KEY",
  "CSRF_INVALID",
  "FORBIDDEN",
  "INSUFFICIENT_SCOPE",
  "POST_NOT_FOUND",
  "NOT_FOUND",
  "SLUG_CONFLICT",
  "CONFLICT",
  "POST_STATE_CONFLICT",
  "RATE_LIMITED",
  "INTERNAL_ERROR",
  "SERVICE_UNAVAILABLE",
] as const;

export const ApiErrorCodeSchema = z.enum(API_ERROR_CODES);
export type ApiErrorCode = z.infer<typeof ApiErrorCodeSchema>;

export const ApiValidationIssueSchema = z.strictObject({
  field: z.enum([
    "title",
    "slug",
    "summary",
    "body",
    "page",
    "limit",
    "email",
    "password",
    "name",
    "expiresInDays",
  ]),
  code: z.enum([
    "REQUIRED",
    "INVALID_TYPE",
    "INVALID_FORMAT",
    "TOO_SHORT",
    "TOO_LONG",
    "OUT_OF_RANGE",
  ]),
});
export type ApiValidationIssue = z.infer<typeof ApiValidationIssueSchema>;

const errorDetails = {
  message: z.string().trim().min(1),
  requestId: z.string().trim().min(1),
};

export const ApiErrorResponseSchema = z.strictObject({
  error: z.discriminatedUnion("code", [
    z.strictObject({
      ...errorDetails,
      code: z.literal("VALIDATION_FAILED"),
      issues: z.array(ApiValidationIssueSchema).nonempty().optional(),
    }),
    z.strictObject({
      ...errorDetails,
      code: ApiErrorCodeSchema.exclude(["VALIDATION_FAILED"]),
    }),
  ]),
});
export type ApiErrorResponse = z.infer<typeof ApiErrorResponseSchema>;

export const HealthResponseSchema = z.strictObject({ status: z.literal("ok") });

export {
  AdminEmailInputSchema,
  AdminUserSchema,
  AuthenticatedSessionSchema,
  CsrfTokenSchema,
  LoginSchema,
  SessionStatusSchema,
  type AdminUser,
  type AuthenticatedSession,
  type Login,
  type SessionStatus,
} from "./admin.js";
export {
  CreateDraftSchema,
  DraftPostSchema,
  PaginationMetadataSchema,
  PaginationQuerySchema,
  PostIdSchema,
  PostListItemSchema,
  PostListSchema,
  PostSchema,
  PostSlugSchema,
  PostStatusSchema,
  PostTimestampSchema,
  PublishedPostSchema,
  UpdateDraftSchema,
  type CreateDraft,
  type Pagination,
  type PaginationMetadata,
  type PaginationQuery,
  type Post,
  type PostList,
  type PostListItem,
  type PostStatus,
  type UpdateDraft,
} from "./posts.js";

export * from "./credentials.js";
export { publishedTools, safeMcpInput, PublishedPostListSchema } from "./mcp.js";
