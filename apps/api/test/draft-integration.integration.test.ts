import { randomBytes, randomUUID } from "node:crypto";
import { request as httpRequest } from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { INestApplication } from "@nestjs/common";
import {
  ApiErrorResponseSchema,
  PostListSchema,
  PostSchema,
  SessionStatusSchema,
} from "@publication-hub/contracts";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { AdminRepository } from "../src/auth/admin.repository.ts";
import { provisionAdmin } from "../src/auth/provision-admin.ts";
import { createApi } from "../src/bootstrap.ts";
import { DatabaseService } from "../src/database/database.module.ts";
import { applyMigrations } from "../src/database/migrations.ts";
import { apiCredentials } from "../src/database/schema.ts";
import { ApiCredentialsRepository } from "../src/integrations/api-credentials.repository.ts";
import { draftCreationScope } from "../src/integrations/draft-scope.ts";
import { generateDraftToken, hashDraftToken } from "../src/integrations/draft-token.ts";
import { createIsolatedDatabase } from "./isolated-database.ts";

const webOrigin = "http://127.0.0.1:3100";
const administrator = { email: "admin@example.test", password: "private fixture draft passphrase" };
const path = "/api/integrations/drafts";
const draft = { title: "Draft fixture", slug: "draft-fixture", body: "# Fixture content" };
const run = promisify(execFile);
let database: Awaited<ReturnType<typeof createIsolatedDatabase>>;
let app: INestApplication;
let repository: ApiCredentialsRepository;
let origin: string;

beforeAll(async () => {
  database = await createIsolatedDatabase();
  await applyMigrations(database);
  const db = new DatabaseService(database);
  repository = new ApiCredentialsRepository(db);
  await provisionAdmin(new AdminRepository(db), administrator.email, administrator.password);
  app = await createApi(database.url, {
    NODE_ENV: "test",
    SESSION_SECRET: randomBytes(32).toString("base64url"),
    PUBLIC_BASE_URL: webOrigin,
  });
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

function request(
  route: string,
  method = "GET",
  headers: Record<string, string> = {},
  body?: unknown,
) {
  return fetch(origin + route, {
    method,
    headers: body === undefined ? headers : { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

async function expectError(response: Response, status: number, code: string, secret = "") {
  expect(response.status).toBe(status);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const body = await response.text();
  if (secret) expect(body.includes(secret)).toBe(false);
  const { error } = ApiErrorResponseSchema.parse(JSON.parse(body));
  expect(error.code).toBe(code);
  expect(error.requestId).toBe(response.headers.get("x-request-id"));
  return error.message;
}

async function login() {
  const response = await request("/api/auth/login", "POST", { origin: webOrigin }, administrator);
  expect(response.status).toBe(200);
  return response.headers.getSetCookie()[0].split(";")[0];
}

async function cli(args: string[], url: URL = database.url) {
  try {
    const output = await run(process.execPath, ["dist/cli/api-key.js", ...args], {
      env: { ...process.env, DATABASE_URL: url.href, LOG_LEVEL: "debug" },
    });
    return { ...output, code: 0 };
  } catch (error) {
    const failure = error as { stdout: string; stderr: string; code: number };
    return { stdout: failure.stdout, stderr: failure.stderr, code: failure.code };
  }
}

it("issues independently via the CLI and delegates to the private draft workflow", async () => {
  const issued = await Promise.all([
    cli(["issue", "--expires-in-days", "1"]),
    cli(["issue", "--expires-in-days", "365"]),
  ]);
  const tokens = issued.map(({ stdout }) => stdout.trim());
  expect(new Set(tokens).size).toBe(2);
  for (const [index, output] of issued.entries()) {
    const token = tokens[index];
    const digest = hashDraftToken(token);
    expect(output.code).toBe(0);
    expect(/^phd_[A-Za-z0-9_-]{43}\n$/.test(output.stdout)).toBe(true);
    expect(output.stderr.includes(token) || output.stderr.includes(digest)).toBe(false);
    const [credential] = await database.db
      .select()
      .from(apiCredentials)
      .where(eq(apiCredentials.keyHash, digest));
    expect(Boolean(credential)).toBe(true);
    expect(output.stderr).toContain(credential.id);
    expect(output.stderr).toContain(draftCreationScope);
    expect(credential.expiresAt.getTime() - credential.createdAt.getTime()).toBe(
      (index === 0 ? 1 : 365) * 86_400_000,
    );
    expect(JSON.stringify(credential).includes(token)).toBe(false);
  }

  const response = await request(path, "POST", bearer(tokens[0]), draft);
  expect(response.status).toBe(201);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get("x-request-id")).toBeTruthy();
  expect(response.headers.getSetCookie()).toEqual([]);
  const post = PostSchema.parse(await response.json());
  expect(post).toMatchObject({ ...draft, status: "draft", publishedAt: null });

  const cookie = await login();
  const adminPath = `/api/admin/posts/${post.id}`;
  expect(PostSchema.parse(await (await request(adminPath, "GET", { cookie })).json())).toEqual(
    post,
  );
  await expectError(await request(`/api/posts/${post.slug}`), 404, "POST_NOT_FOUND");
  expect(PostListSchema.parse(await (await request("/api/posts")).json()).data).toEqual([]);

  for (const [method, route] of [
    ["GET", "/api/admin/posts"],
    ["POST", "/api/admin/posts"],
    ["GET", adminPath],
    ["PATCH", adminPath],
    ["DELETE", adminPath],
    ["POST", adminPath + "/publish"],
    ["POST", adminPath + "/unpublish"],
  ]) {
    await expectError(
      await request(route, method, {
        ...bearer(tokens[0]),
        cookie: "unrelated=1",
        origin: webOrigin,
        "x-csrf-token": "fixture",
      }),
      401,
      "AUTH_REQUIRED",
    );
  }
  expect(
    SessionStatusSchema.parse(
      await (await request("/api/auth/session", "GET", bearer(tokens[0]))).json(),
    ),
  ).toEqual({ authenticated: false });
  await expectError(await request(path, "POST", { cookie }, draft), 401, "INVALID_API_KEY");
  await expectError(
    await request(path, "POST", { cookie, authorization: "Bearer invalid" }, draft),
    401,
    "INVALID_API_KEY",
  );
  await expectError(await request(path, "POST", bearer(tokens[0]), draft), 409, "SLUG_CONFLICT");
  for (const invalid of [
    { ...draft, title: "" },
    { ...draft, slug: "invalid slug" },
    { ...draft, body: "" },
    { ...draft, body: "x".repeat(50_001) },
    { ...draft, status: "published" },
    { slug: "missing-fields" },
  ]) {
    await expectError(
      await request(path, "POST", bearer(tokens[0]), invalid),
      400,
      "VALIDATION_FAILED",
    );
  }

  const id = issued[0].stderr.match(/Credential ID: ([\w-]+)/)?.[1];
  if (!id) throw new Error("No credential ID returned.");
  const results = await Promise.all([cli(["revoke", "--id", id]), cli(["revoke", "--id", id])]);
  expect(results.map(({ code, stdout }) => ({ code, stdout }))).toEqual([
    { code: 0, stdout: "" },
    { code: 0, stdout: "" },
  ]);
  expect(results.map(({ stderr }) => stderr.trim()).sort()).toEqual([
    "Credential already revoked.",
    "Credential revoked.",
  ]);
  expect((await cli(["revoke", "--id", randomUUID()])).code).toBe(1);
  await expectError(
    await request(path, "POST", bearer(tokens[0]), { ...draft, slug: "revoked" }),
    401,
    "INVALID_API_KEY",
  );
  expect(
    (await request(path, "POST", bearer(tokens[1]), { ...draft, slug: "other-key" })).status,
  ).toBe(201);
  expect(
    SessionStatusSchema.parse(await (await request("/api/auth/session", "GET", { cookie })).json())
      .authenticated,
  ).toBe(true);

  await provisionAdmin(
    new AdminRepository(new DatabaseService(database)),
    administrator.email,
    administrator.password,
    true,
  );
  expect(
    (await request(path, "POST", bearer(tokens[1]), { ...draft, slug: "admin-replaced" })).status,
  ).toBe(201);
});

it("rejects missing, malformed, unknown, expired and duplicate credentials", async () => {
  const credential = await repository.issue(1);
  const unknown = generateDraftToken();
  for (const [route, headers, input] of [
    [path, {}, draft],
    [path, { authorization: "Basic fixture" }, draft],
    [path, { authorization: "Bearer" }, draft],
    [path, { authorization: `Bearer ${unknown}, Bearer ${unknown}` }, draft],
    [path, bearer(unknown), draft],
    [path, { cookie: `apiKey=${credential.token}` }, draft],
    [path + `?token=${credential.token}`, {}, draft],
    [path, {}, { ...draft, token: credential.token }],
  ] as [string, Record<string, string>, unknown][]) {
    expect(
      await expectError(
        await request(route, "POST", headers, input),
        401,
        "INVALID_API_KEY",
        unknown,
      ),
    ).toBe("Invalid API key");
  }

  const statuses = await new Promise<number | undefined>((resolve, reject) => {
    const body = JSON.stringify({ ...draft, slug: "ambiguous-authorization" });
    const req = httpRequest(
      origin + path,
      {
        method: "POST",
        headers: [
          "host",
          new URL(origin).host,
          "Authorization",
          `Bearer ${credential.token}`,
          "authorization",
          `Bearer ${unknown}`,
          "content-type",
          "application/json",
          "content-length",
          String(Buffer.byteLength(body)),
        ],
      },
      (res) => {
        res.resume();
        res.on("end", () => resolve(res.statusCode));
      },
    );
    req.on("error", reject);
    req.end(body);
  });
  expect(statuses).toBe(401);

  try {
    vi.setSystemTime(credential.expiresAt.getTime() - 1);
    expect(await repository.findActiveScope(hashDraftToken(credential.token))).toBe(
      draftCreationScope,
    );
    vi.setSystemTime(credential.expiresAt);
    expect(await repository.findActiveScope(hashDraftToken(credential.token))).toBeUndefined();
    await expectError(
      await request(path, "POST", bearer(credential.token), draft),
      401,
      "INVALID_API_KEY",
      credential.token,
    );
  } finally {
    vi.useRealTimers();
  }
  expect(
    SessionStatusSchema.parse(
      await (await request("/api/auth/session", "GET", { cookie: await login() })).json(),
    ).authenticated,
  ).toBe(true);
});

it("keeps CLI failures and API diagnostics free of sensitive input", async () => {
  const marker = "unique-fixture-secret-marker";
  for (const args of [
    ["issue"],
    ["issue", "--expires-in-days", "0"],
    ["issue", "--expires-in-days", "366"],
    ["issue", "--expires-in-days", "1.5"],
    ["issue", "--expires-in-days", "1", "--expires-in-days", "2"],
    ["issue", "--" + marker],
    ["revoke", "--id", marker],
  ]) {
    const output = await cli(args);
    expect(output.code).toBe(1);
    expect(output.stdout).toBe("");
    expect(output.stderr.includes(marker)).toBe(false);
  }
  const empty = await createIsolatedDatabase();
  try {
    const output = await cli(["issue", "--expires-in-days", "1"], empty.url);
    expect(output.code).toBe(1);
    expect(output.stdout).toBe("");
    expect(output.stderr).toBe(
      "Credential operation failed. Check database access and apply the migrations first.\n",
    );
  } finally {
    await empty.dispose();
  }

  const credential = await repository.issue(1);
  const digest = hashDraftToken(credential.token);
  const debugApp = await createApi(database.url, {
    NODE_ENV: "production",
    PUBLIC_BASE_URL: "https://example.test",
    SESSION_SECRET: randomBytes(32).toString("base64url"),
    LOG_LEVEL: "debug",
  });
  const debugLookup = vi.spyOn(debugApp.get(ApiCredentialsRepository), "findActiveScope");
  const previousOrigin = origin;
  const logger = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  const errorLogger = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  try {
    await debugApp.listen(0, "127.0.0.1");
    origin = await debugApp.getUrl();
    const response = await request(path, "POST", bearer(credential.token), {
      ...draft,
      slug: "logged-draft",
      body: marker,
    });
    expect(response.status).toBe(201);
    debugLookup.mockRejectedValueOnce(new Error(`${marker} ${credential.token} ${digest}`));
    await expectError(
      await request(path, "POST", bearer(credential.token), draft),
      500,
      "INTERNAL_ERROR",
      credential.token,
    );
    const logs = [...logger.mock.calls, ...errorLogger.mock.calls]
      .map(([chunk]) => String(chunk))
      .join("");
    expect(logs.includes("apiCredentials.findActiveScope")).toBe(true);
    expect(logs.includes(marker) || logs.includes(credential.token) || logs.includes(digest)).toBe(
      false,
    );
  } finally {
    origin = previousOrigin;
    debugLookup.mockRestore();
    logger.mockRestore();
    errorLogger.mockRestore();
    await debugApp.close();
  }
});
