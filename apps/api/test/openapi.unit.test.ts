import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import SwaggerParser from "@apidevtools/swagger-parser";
import { expect, it } from "vitest";
import { createOpenApiDocument } from "../src/openapi/document.ts";

it("generates a deterministic, valid OpenAPI document for the implemented public routes", async () => {
  const generated = createOpenApiDocument();
  expect(JSON.stringify(generated)).toBe(JSON.stringify(createOpenApiDocument()));
  const directory = await mkdtemp(join(tmpdir(), "publication-hub-openapi-"));
  try {
    const spec = join(directory, "openapi.json");
    await writeFile(spec, JSON.stringify(generated));
    await SwaggerParser.validate(spec, { resolve: { external: false } });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
  expect(Object.keys(generated.paths)).toEqual([
    "/api/health/live",
    "/api/posts",
    "/api/posts/{slug}",
    "/api/auth/login",
    "/api/auth/session",
    "/api/auth/logout",
    "/api/admin/posts",
    "/api/admin/posts/{id}",
    "/api/admin/posts/{id}/publish",
    "/api/admin/posts/{id}/unpublish",
    "/api/admin/integrations/credentials",
    "/api/admin/integrations/credentials/{id}/revoke",
    "/api/integrations/drafts",
  ]);
});

it("retains strict input fields, bounds, defaults and response-only fields in the generated schemas", () => {
  const { schemas } = createOpenApiDocument().components;
  expect(schemas.CreateDraft).toMatchObject({
    additionalProperties: false,
    required: expect.arrayContaining(["title", "slug", "body"]),
    properties: {
      title: { maxLength: 160 },
      body: { maxLength: 50_000 },
      summary: { anyOf: [{ type: "string", maxLength: 300 }, { type: "null" }] },
    },
  });
  expect(schemas.CreateDraft.required).not.toContain("summary");
  expect(schemas.CreateDraft.properties).not.toHaveProperty("status");
  expect(schemas.UpdateDraft).toMatchObject({ additionalProperties: false, minProperties: 1 });
  expect(schemas.UpdateDraft.properties).not.toHaveProperty("slug");
  expect(JSON.stringify(schemas.PostListItem)).not.toContain('"body"');
  expect(schemas.Post).toMatchObject({
    oneOf: [
      { properties: { publishedAt: { type: "null" } } },
      { properties: { publishedAt: { type: "string" } } },
    ],
  });
  expect(schemas.PaginationQuery).toMatchObject({
    type: "object",
    properties: {
      page: { type: "string", default: "1" },
      limit: { type: "string", default: "10" },
    },
  });
  expect(schemas.AdminUser.properties).not.toHaveProperty("passwordHash");
  expect(schemas.ApiErrorCode.enum).toContain("REQUEST_REJECTED");
  expect(schemas.ApiErrorResponse.properties).toHaveProperty("error");
});

it("documents the public pagination and slug parameters, cache headers and safe errors", () => {
  const { paths, components } = createOpenApiDocument();
  const list = paths["/api/posts"].get;
  expect(list.parameters).toEqual(
    ["page", "limit"].map((name) => ({
      name,
      in: "query",
      required: false,
      schema: { $ref: `#/components/schemas/PaginationQuery/properties/${name}` },
    })),
  );
  expect(paths["/api/posts/{slug}"].get.parameters).toEqual([
    { name: "slug", in: "path", required: true, schema: { $ref: "#/components/schemas/PostSlug" } },
  ]);
  for (const read of [list, paths["/api/posts/{slug}"].get]) {
    expect(read.responses["200"].headers).toHaveProperty("X-Request-Id");
    expect(read.responses["200"].headers["Cache-Control"].schema.const).toBe("no-store");
    expect(read.responses["400"].$ref).toBe("#/components/responses/ApiError");
  }
  expect(components.schemas.PaginationQuery.properties).toMatchObject({
    page: { default: "1" },
    limit: { default: "10" },
  });
  expect(paths["/api/posts/{slug}"].get.responses["404"].$ref).toBe(
    "#/components/responses/ApiError",
  );
});

it("documents cookie authentication, CSRF and revision headers", () => {
  const { paths, components } = createOpenApiDocument();
  expect(components.securitySchemes.AdminSession.name).toBe("__Host-ph.sid");
  expect(paths["/api/auth/login"].post.requestBody.content["application/json"].schema.$ref).toBe(
    "#/components/schemas/Login",
  );
  const patch = paths["/api/admin/posts/{id}"].patch;
  expect(patch.security).toContainEqual({ AdminSession: [] });
  expect(patch.parameters.map(({ name }) => name)).toEqual([
    "Origin",
    "X-CSRF-Token",
    "X-Expected-Updated-At",
  ]);
  expect(paths["/api/admin/posts/{id}"].delete.responses["204"]).not.toHaveProperty("content");
});

it("documents draft-only Bearer access with the shared draft and post schemas", () => {
  const { paths, components } = createOpenApiDocument();
  const { post } = paths["/api/integrations/drafts"];
  expect(components.securitySchemes.ScopedDraftBearer).toMatchObject({
    type: "http",
    scheme: "bearer",
  });
  expect(post.security).toEqual([{ ScopedDraftBearer: [] }]);
  expect(post.description).toContain("posts:draft:create");
  expect(post.requestBody).toEqual(paths["/api/admin/posts"].post.requestBody);
  expect(post.responses["201"].content).toEqual(
    paths["/api/admin/posts"].post.responses["201"].content,
  );
  expect(post.responses["201"].headers).toMatchObject({
    "X-Request-Id": expect.any(Object),
    "Cache-Control": { schema: { const: "no-store" } },
  });
  expect(post.responses["401"].description).toBe("INVALID_API_KEY");
  expect(post.responses["403"].description).toBe("INSUFFICIENT_SCOPE");
});

it("documents credential management as cookie-only with CSRF on writes and a metadata-only list", () => {
  const { paths, components } = createOpenApiDocument();
  const credentials = paths["/api/admin/integrations/credentials"];
  expect(credentials.get.security).toEqual([{ AdminSession: [] }, { LocalAdminSession: [] }]);
  expect(credentials.post.parameters.map(({ name }) => name)).toEqual(["Origin", "X-CSRF-Token"]);
  expect(paths["/api/admin/integrations/credentials/{id}/revoke"].post.responses).toHaveProperty(
    "204",
  );
  expect(JSON.stringify(components.schemas.ApiCredentialList)).not.toMatch(
    /"token"|keyHash|csrfToken/,
  );
  expect(components.schemas.IssuedApiCredential.properties).toHaveProperty("token");
  expect(paths["/api/integrations/drafts"].post.responses).toHaveProperty("429");
});
