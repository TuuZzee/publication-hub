import {
  AdminUserSchema,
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
    },
    components: {
      securitySchemes: {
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
