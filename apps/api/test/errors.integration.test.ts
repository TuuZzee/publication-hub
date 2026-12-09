import "reflect-metadata";
import { randomBytes } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import {
  Body,
  Controller,
  Get,
  Inject,
  Logger,
  Param,
  Post,
  Query,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  ApiErrorResponseSchema,
  CreateDraftSchema,
  PaginationQuerySchema,
  type CreateDraft,
  type Pagination,
} from "@publication-hub/contracts";
import pg from "pg";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createApi } from "../src/bootstrap.ts";
import { DatabaseService } from "../src/database/database.module.ts";
import { applyMigrations } from "../src/database/migrations.ts";
import { posts } from "../src/database/schema.ts";
import { ApiError } from "../src/errors/api-error.ts";
import { ZodValidationPipe } from "../src/errors/zod-validation.ts";
import { createIsolatedDatabase } from "./isolated-database.ts";

const secretText = "private-credential /private/file.sql";
const fixture = "/api/contract-fixture";

@Controller("contract-fixture")
class ErrorFixtureController {
  private readonly database: DatabaseService;

  constructor(@Inject(DatabaseService) database: DatabaseService) {
    this.database = database;
  }

  @Post()
  async create(@Body(new ZodValidationPipe(CreateDraftSchema)) draft: CreateDraft) {
    await this.database.db.insert(posts).values(draft);
    return { ok: true };
  }

  @Get("pagination")
  pagination(@Query(new ZodValidationPipe(PaginationQuerySchema)) query: Pagination) {
    return query;
  }

  @Get("failure/:kind")
  fail(@Param("kind") kind: string) {
    if (kind === "http") throw new ServiceUnavailableException(secretText);
    if (kind === "domain") throw new ApiError("POST_NOT_FOUND");
    if (kind === "unknown-db") {
      const error = new pg.DatabaseError(secretText, 0, "error");
      error.code = "23505";
      error.constraint = "posts_pkey";
      throw error;
    }
    throw new Error(secretText);
  }
}

let database: Awaited<ReturnType<typeof createIsolatedDatabase>>;
let app: INestApplication;
let origin: string;

beforeAll(async () => {
  database = await createIsolatedDatabase();
  await applyMigrations(database);
  app = await createApi(
    database.url,
    {
      NODE_ENV: "test",
      SESSION_SECRET: randomBytes(32).toString("base64url"),
      PUBLIC_BASE_URL: "http://127.0.0.1:3100",
    },
    ErrorFixtureController,
  );
  await app.listen(0, "127.0.0.1");
  origin = await app.getUrl();
});

afterAll(async () => {
  try {
    await app?.close();
  } finally {
    await database?.dispose();
  }
});

async function standardError(response: Response, status: number) {
  expect(response.status).toBe(status);
  const body = await response.text();
  expect(body).not.toContain(secretText);
  expect(body).not.toContain("private-credential");
  expect(body).not.toContain("/private/file.sql");
  const { error } = ApiErrorResponseSchema.parse(JSON.parse(body));
  expect(error.requestId).toMatch(/^[a-f0-9-]{36}$/);
  expect(response.headers.get("x-request-id")).toBe(error.requestId);
  expect(response.headers.get("cache-control")).toBe("no-store");
  return error;
}

function send(body: string, requestId = "untrusted-client-id") {
  return fetch(origin + fixture, {
    method: "POST",
    headers: { "content-type": "application/json", "x-request-id": requestId },
    body,
  });
}

it("returns allowlisted Zod issues and replaces inbound request IDs", async () => {
  const error = await standardError(
    await send(
      JSON.stringify({
        slug: "Invalid!",
        body: "Draft",
        "private-credential": secretText,
      }),
    ),
    400,
  );
  expect(error).toMatchObject({
    code: "VALIDATION_FAILED",
    message: "Invalid request",
    issues: [
      { field: "title", code: "REQUIRED" },
      { field: "slug", code: "INVALID_FORMAT" },
    ],
  });
  expect(error.requestId).not.toBe("untrusted-client-id");
  const query = await fetch(origin + fixture + "/pagination?limit=2");
  expect(await query.json()).toEqual({ page: 1, limit: 2 });
  const duplicate = await standardError(
    await fetch(origin + fixture + "/pagination?limit=2&limit=3"),
    400,
  );
  expect(duplicate).toMatchObject({
    code: "VALIDATION_FAILED",
    issues: [{ field: "limit", code: "INVALID_TYPE" }],
  });
});

it.each([
  [`${fixture}/failure/http`, 503, "SERVICE_UNAVAILABLE"],
  [`${fixture}/failure/domain`, 404, "POST_NOT_FOUND"],
  [`${fixture}/failure/unknown`, 500, "INTERNAL_ERROR"],
  [`${fixture}/failure/unknown-db`, 500, "INTERNAL_ERROR"],
  ["/api/private-credential", 404, "NOT_FOUND"],
] as const)("normalizes errors from %s", async (path, status, code) => {
  using log = vi.spyOn(Logger.prototype, "error").mockImplementation(() => {});
  const error = await standardError(await fetch(origin + path), status);
  expect(error.code).toBe(code);
  if (status >= 500) {
    expect(log).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        event: "http.exception",
        requestId: error.requestId,
        status,
        code,
      }),
    );
  } else {
    expect(log).not.toHaveBeenCalled();
  }
});

it("hides parser errors and maps the actual PostgreSQL slug constraint", async () => {
  const malformed = await standardError(await send('{"title": private-credential}'), 400);
  expect(malformed).toMatchObject({ code: "VALIDATION_FAILED", message: "Invalid request" });
  const draft = JSON.stringify({ title: "Sample", body: "# Text", slug: "duplicate" });
  const created = await send(draft);
  expect(created.status).toBe(201);
  expect(created.headers.get("x-request-id")).toMatch(/^[a-f0-9-]{36}$/);
  expect((await standardError(await send(draft), 409)).code).toBe("SLUG_CONFLICT");
});

it("keeps the error fixture out of normal application startup", async () => {
  const normal = await createApi(undefined, { NODE_ENV: "test" });
  try {
    await normal.listen(0, "127.0.0.1");
    const error = await standardError(
      await fetch((await normal.getUrl()) + fixture + "/pagination"),
      404,
    );
    expect(error.code).toBe("NOT_FOUND");
  } finally {
    await normal.close();
  }
});

it("accepts the Markdown character limit even for escaped Unicode and sanitizes larger payloads", async () => {
  const escaped = "\\ud83d\\udcda".repeat(50_000);
  expect((await send(`{"title":"Unicode","slug":"unicode","body":"${escaped}"}`)).status).toBe(201);
  const tooLarge = await standardError(
    await send(`{"title":"Large","slug":"large","body":"${escaped.repeat(2)}"}`),
    413,
  );
  expect(tooLarge.code).toBe("VALIDATION_FAILED");
});
