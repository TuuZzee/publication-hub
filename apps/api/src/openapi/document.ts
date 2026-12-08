import {
  AdminUserSchema,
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
  PostStatusSchema,
  UpdateDraftSchema,
} from "@publication-hub/contracts";
import type { ZodType } from "zod";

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
    },
    components: {
      responses: {
        ApiError: {
          description: "Standard API error",
          headers: { "X-Request-Id": requestId },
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
        CreateDraft: fromZod(CreateDraftSchema, "input"),
        UpdateDraft: fromZod(UpdateDraftSchema, "input"),
        Post: fromZod(PostSchema),
        PostListItem: fromZod(PostListItemSchema),
        PostList: fromZod(PostListSchema),
        PaginationQuery: fromZod(PaginationQuerySchema, "input"),
        PaginationMetadata: fromZod(PaginationMetadataSchema),
        AdminUser: fromZod(AdminUserSchema),
      },
    },
  };
}
