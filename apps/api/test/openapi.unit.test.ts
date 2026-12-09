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
