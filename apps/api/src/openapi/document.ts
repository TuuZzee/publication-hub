import {
  AdminUserSchema,
  ApiCredentialIdSchema,
  ApiCredentialListSchema,
  CreateApiCredentialSchema,
  IssuedApiCredentialSchema,
  AuthenticatedSessionSchema,
  CsrfTokenSchema,
  LoginSchema,
  PostIdSchema,
  PostTimestampSchema,
  SessionStatusSchema,
  ApiErrorCodeSchema,
  ApiErrorResponseSchema,
  ApiValidationIssueSchema,
  CreateDraftSchema,
  HealthResponseSchema,
  PaginationMetadataSchema,
  PaginationQuerySchema,
  PostListItemSchema,
  PostListSchema,
  PostSchema,
  PostSlugSchema,
  PostStatusSchema,
  UpdateDraftSchema,
} from "@publication-hub/contracts";
import type { ZodType } from "zod";
import { draftCreationScope } from "../integrations/draft-scope.ts";
import { authAndAdminPaths } from "./admin-paths.ts";

function fromZod(schema: ZodType, io: "input" | "output" = "output") {
  const generated = schema.toJSONSchema({ io, target: "draft-2020-12" });
  delete generated.$schema;
  return generated;
}

export function createOpenApiDocument() {
  const requestId = {
    description: "Server-generated request identifier.",
    schema: { type: "string", format: "uuid" },
  };
  const postHeaders = {
    "X-Request-Id": requestId,
    "Cache-Control": {
      description: "Responses must not be stored by caches.",
      schema: { const: "no-store" },
    },
  };
  const error = { $ref: "#/components/responses/ApiError" };
  return {
    openapi: "3.1.0",
    info: { title: "Publishing Hub API", version: "0.1.0" },
    paths: {
      "/api/health/live": {
        get: {
          operationId: "getLiveness",
          summary: "Check API liveness",
          responses: {
            "200": {
              description: "API is running",
              headers: { "X-Request-Id": requestId },
              content: {
                "application/json": { schema: { $ref: "#/components/schemas/HealthResponse" } },
              },
            },
            default: { $ref: "#/components/responses/ApiError" },
          },
        },
      },
      "/api/posts": {
        get: {
          operationId: "listPublishedPosts",
          summary: "List published post summaries",
          description:
            "Sorts by publication time and ID descending. The total counts published posts only. Pages beyond the results are empty. Extra or repeated query parameters are invalid.",
          parameters: ["page", "limit"].map((name) => ({
            name,
            in: "query",
            required: false,
            schema: { $ref: `#/components/schemas/PaginationQuery/properties/${name}` },
          })),
          responses: {
            "200": {
              description: "Published post summaries and pagination metadata",
              headers: postHeaders,
              content: {
                "application/json": { schema: { $ref: "#/components/schemas/PostList" } },
              },
            },
            "400": error,
            "500": error,
          },
        },
      },
      "/api/posts/{slug}": {
        get: {
          operationId: "getPublishedPost",
          summary: "Read a published post",
          description:
            "Includes the full Markdown body. Draft and missing slugs return the same 404 error.",
          parameters: [
            {
              name: "slug",
              in: "path",
              required: true,
              schema: { $ref: "#/components/schemas/PostSlug" },
            },
          ],
          responses: {
            "200": {
              description: "Published post detail",
              headers: postHeaders,
              content: { "application/json": { schema: { $ref: "#/components/schemas/Post" } } },
            },
            "400": error,
            "404": error,
            "500": error,
          },
        },
      },
      ...authAndAdminPaths(postHeaders),
      "/api/integrations/drafts": {
        post: {
          operationId: "createIntegrationDraft",
          summary: "Create an unpublished draft with a machine credential",
          description: `Requires \`${draftCreationScope}\`. Uses no browser session or CSRF header.`,
          security: [{ ScopedDraftBearer: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/CreateDraft" } },
            },
          },
          responses: {
            "201": {
              description: "New draft with no publication timestamp",
              headers: postHeaders,
              content: { "application/json": { schema: { $ref: "#/components/schemas/Post" } } },
            },
            "400": { ...error, description: "VALIDATION_FAILED" },
            "401": { ...error, description: "INVALID_API_KEY" },
            "403": { ...error, description: "INSUFFICIENT_SCOPE" },
            "409": { ...error, description: "SLUG_CONFLICT" },
            "413": { ...error, description: "VALIDATION_FAILED (request exceeds the JSON limit)" },
            "429": {
              ...error,
              description: "RATE_LIMITED (30 attempts per credential per 60-minute fixed window)",
            },
            "500": { ...error, description: "INTERNAL_ERROR" },
          },
        },
      },
    },
    components: {
      securitySchemes: {
        ScopedDraftBearer: {
          type: "http",
          scheme: "bearer",
          description: "Restricted machine credential for creating unpublished drafts.",
        },
        AdminSession: {
          type: "apiKey",
          in: "cookie",
          name: "__Host-ph.sid",
          description: "HTTPS production session.",
        },
        LocalAdminSession: {
          type: "apiKey",
          in: "cookie",
          name: "ph.local.sid",
          description: "Loopback HTTP development session.",
        },
      },
      responses: {
        ApiError: {
          description:
            "Standard API error. REQUEST_REJECTED covers other client HTTP errors and preserves their status.",
          headers: postHeaders,
          content: {
            "application/json": { schema: { $ref: "#/components/schemas/ApiErrorResponse" } },
          },
        },
      },
      schemas: {
        HealthResponse: fromZod(HealthResponseSchema),
        ApiErrorCode: fromZod(ApiErrorCodeSchema),
        ApiErrorResponse: fromZod(ApiErrorResponseSchema),
        ApiValidationIssue: fromZod(ApiValidationIssueSchema),
        PostStatus: fromZod(PostStatusSchema),
        PostSlug: fromZod(PostSlugSchema),
        CreateDraft: fromZod(CreateDraftSchema, "input"),
        UpdateDraft: fromZod(UpdateDraftSchema, "input"),
        Post: fromZod(PostSchema),
        PostListItem: fromZod(PostListItemSchema),
        PostList: fromZod(PostListSchema),
        PaginationQuery: fromZod(PaginationQuerySchema, "input"),
        PaginationMetadata: fromZod(PaginationMetadataSchema),
        AdminUser: fromZod(AdminUserSchema),
        ApiCredentialId: fromZod(ApiCredentialIdSchema),
        ApiCredentialList: fromZod(ApiCredentialListSchema),
        CreateApiCredential: fromZod(CreateApiCredentialSchema, "input"),
        IssuedApiCredential: fromZod(IssuedApiCredentialSchema),
        Login: fromZod(LoginSchema, "input"),
        AuthenticatedSession: fromZod(AuthenticatedSessionSchema),
        SessionStatus: fromZod(SessionStatusSchema),
        CsrfToken: fromZod(CsrfTokenSchema),
        PostId: fromZod(PostIdSchema),
        PostTimestamp: fromZod(PostTimestampSchema),
      },
    },
  };
}
