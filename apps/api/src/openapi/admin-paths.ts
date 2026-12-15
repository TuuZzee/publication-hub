const schema = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const error = { $ref: "#/components/responses/ApiError" };
const errors = (...statuses: number[]) =>
  Object.fromEntries(statuses.map((status) => [status, error]));
const cookie = [{ AdminSession: [] }, { LocalAdminSession: [] }];
const origin = {
  name: "Origin",
  in: "header",
  required: true,
  schema: { type: "string" },
  description: "Must match the configured public origin.",
};
const csrf = { name: "X-CSRF-Token", in: "header", required: true, schema: schema("CsrfToken") };
const revision = {
  name: "X-Expected-Updated-At",
  in: "header",
  required: true,
  schema: schema("PostTimestamp"),
  description: "The last-seen updatedAt value.",
};
const id = { name: "id", in: "path", required: true, schema: schema("PostId") };
const body = (name: string) => ({
  required: true,
  content: { "application/json": { schema: schema(name) } },
});
const mutationHeaders = [origin, csrf];
const postMutationHeaders = [...mutationHeaders, revision];

export function authAndAdminPaths(headers: Record<string, object>) {
  const success = (description: string, name?: string, setsCookie = false) => ({
    description,
    headers: setsCookie
      ? {
          ...headers,
          "Set-Cookie": {
            schema: { type: "string" },
            description: "HttpOnly session cookie, Secure in HTTPS mode.",
          },
        }
      : headers,
    ...(name ? { content: { "application/json": { schema: schema(name) } } } : {}),
  });
  const writeErrors = errors(400, 401, 403, 404, 409, 500);

  return {
    "/api/auth/login": {
      post: {
        operationId: "login",
        parameters: [origin],
        requestBody: body("Login"),
        responses: {
          "200": success("Authenticated session", "AuthenticatedSession", true),
          ...errors(400, 401, 403, 429, 500, 503),
        },
      },
    },
    "/api/auth/session": {
      get: {
        operationId: "getSession",
        security: [{}, ...cookie],
        responses: {
          "200": success("Current authentication state", "SessionStatus"),
          ...errors(500),
        },
      },
    },
    "/api/auth/logout": {
      post: {
        operationId: "logout",
        security: cookie,
        parameters: mutationHeaders,
        responses: {
          "204": success("Session destroyed and cookie cleared", undefined, true),
          ...errors(401, 403, 500),
        },
      },
    },
    "/api/admin/posts": {
      get: {
        operationId: "listAdminPosts",
        security: cookie,
        description: "Lists all post summaries ordered by update time and ID descending.",
        parameters: ["page", "limit"].map((name) => ({
          name,
          in: "query",
          required: false,
          schema: { $ref: `#/components/schemas/PaginationQuery/properties/${name}` },
        })),
        responses: {
          "200": success("Post summaries and pagination metadata", "PostList"),
          ...errors(400, 401, 500),
        },
      },
      post: {
        operationId: "createDraft",
        security: cookie,
        parameters: mutationHeaders,
        requestBody: body("CreateDraft"),
        responses: { "201": success("Created draft", "Post"), ...errors(400, 401, 403, 409, 500) },
      },
    },
    "/api/admin/posts/{id}": {
      parameters: [id],
      get: {
        operationId: "readAdminPost",
        security: cookie,
        responses: { "200": success("Post detail", "Post"), ...errors(400, 401, 404, 500) },
      },
      patch: {
        operationId: "updateDraft",
        security: cookie,
        parameters: postMutationHeaders,
        requestBody: body("UpdateDraft"),
        responses: { "200": success("Updated draft", "Post"), ...writeErrors },
      },
      delete: {
        operationId: "deleteDraft",
        security: cookie,
        parameters: postMutationHeaders,
        responses: { "204": success("Draft deleted"), ...writeErrors },
      },
    },
    "/api/admin/posts/{id}/publish": {
      parameters: [id],
      post: {
        operationId: "publishDraft",
        security: cookie,
        parameters: postMutationHeaders,
        responses: { "200": success("Published post", "Post"), ...writeErrors },
      },
    },
    "/api/admin/posts/{id}/unpublish": {
      parameters: [id],
      post: {
        operationId: "unpublishPost",
        security: cookie,
        parameters: postMutationHeaders,
        responses: { "200": success("Unpublished draft", "Post"), ...writeErrors },
      },
    },
    "/api/admin/integrations/credentials": {
      get: {
        operationId: "listApiCredentials",
        security: cookie,
        description: "Non-secret metadata ordered by creation time and ID descending.",
        parameters: ["page", "limit"].map((name) => ({
          name,
          in: "query",
          required: false,
          schema: schema(`PaginationQuery/properties/${name}`),
        })),
        responses: {
          "200": success("Credential metadata and pagination", "ApiCredentialList"),
          ...errors(400, 401, 500),
        },
      },
      post: {
        operationId: "issueApiCredential",
        security: cookie,
        parameters: mutationHeaders,
        requestBody: body("CreateApiCredential"),
        responses: {
          "201": success(
            "Issued credential. The plaintext token is returned once.",
            "IssuedApiCredential",
          ),
          ...errors(400, 401, 403, 500),
        },
      },
    },
    "/api/admin/integrations/credentials/{id}/revoke": {
      parameters: [{ ...id, schema: schema("ApiCredentialId") }],
      post: {
        operationId: "revokeApiCredential",
        security: cookie,
        parameters: mutationHeaders,
        responses: {
          "204": success("Credential revoked or already revoked"),
          ...errors(400, 401, 403, 404, 500),
        },
      },
    },
  };
}
