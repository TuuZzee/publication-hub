import { randomBytes } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import {
  ApiCredentialListSchema,
  ApiErrorResponseSchema,
  IssuedApiCredentialSchema,
} from "@publication-hub/contracts";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { AdminRepository } from "../src/auth/admin.repository.ts";
import { provisionAdmin } from "../src/auth/provision-admin.ts";
import { createApi } from "../src/bootstrap.ts";
import { DatabaseService } from "../src/database/database.module.ts";
import { applyMigrations } from "../src/database/migrations.ts";
import { apiCredentials, posts } from "../src/database/schema.ts";
import { ApiCredentialsRepository } from "../src/integrations/api-credentials.repository.ts";
import { hashDraftToken } from "../src/integrations/draft-token.ts";
import { createIsolatedDatabase } from "./isolated-database.ts";

const admin = "/api/admin/integrations/credentials";
const drafts = "/api/integrations/drafts";
const web = "http://127.0.0.1:3100";
const administrator = { email: "mcp-admin@example.test", password: "mcp fixture passphrase" };
const env = {
  NODE_ENV: "test",
  PUBLIC_BASE_URL: web,
  SESSION_SECRET: randomBytes(32).toString("base64url"),
};
let database: Awaited<ReturnType<typeof createIsolatedDatabase>>;
let app: INestApplication;
let otherApp: INestApplication;
let origin: string;
let otherOrigin: string;
let credentials: ApiCredentialsRepository;

beforeAll(async () => {
  database = await createIsolatedDatabase();
  await applyMigrations(database);
  const db = new DatabaseService(database);
  credentials = new ApiCredentialsRepository(db);
  await provisionAdmin(new AdminRepository(db), administrator.email, administrator.password);
  app = await createApi(database.url, env);
  await app.listen(0, "127.0.0.1");
  origin = await app.getUrl();
  otherApp = await createApi(database.url, env);
  await otherApp.listen(0, "127.0.0.1");
  otherOrigin = await otherApp.getUrl();
});
afterAll(async () => {
  try {
    await Promise.all([app?.close(), otherApp?.close()]);
  } finally {
    await database?.dispose();
  }
});

function request(
  path: string,
  method = "GET",
  headers: Record<string, string> = {},
  body?: unknown,
  target = origin,
) {
  return fetch(target + path, {
    method,
    headers: body === undefined ? headers : { ...headers, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
async function login() {
  const response = await request("/api/auth/login", "POST", { origin: web }, administrator);
  expect(response.status).toBe(200);
  return {
    cookie: response.headers.getSetCookie()[0].split(";")[0],
    "x-csrf-token": (await response.json()).csrfToken as string,
    origin: web,
  };
}
async function expectError(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const { error } = ApiErrorResponseSchema.parse(await response.json());
  expect(error.code).toBe(code);
  expect(error.requestId).toBe(response.headers.get("x-request-id"));
}
function machine(token: string, slug: string, body: unknown = "body", target = origin) {
  return request(
    drafts,
    "POST",
    { authorization: `Bearer ${token}` },
    { title: slug, slug, body },
    target,
  );
}

it("uses only admin session and CSRF for paginated metadata, issuance and concurrent revocation", async () => {
  const session = await login();
  const legacy = await credentials.issue(1);
  const bearer = { authorization: `Bearer ${legacy.token}` };
  const input = { name: "Local Codex", expiresInDays: 7 };
  const legacyRevoke = `${admin}/${legacy.id}/revoke`;
  for (const headers of [{}, bearer]) {
    await expectError(await request(admin, "GET", headers), 401, "AUTH_REQUIRED");
    await expectError(await request(admin, "POST", headers, input), 401, "AUTH_REQUIRED");
    await expectError(await request(legacyRevoke, "POST", headers), 401, "AUTH_REQUIRED");
  }
  await expectError(
    await request(admin, "POST", { cookie: session.cookie, origin: web }, input),
    403,
    "CSRF_INVALID",
  );
  await expectError(
    await request(legacyRevoke, "POST", { ...session, origin: "http://127.0.0.1:9" }),
    403,
    "CSRF_INVALID",
  );
  await expectError(
    await request(drafts, "POST", session, { title: "x", slug: "x", body: "x" }),
    401,
    "INVALID_API_KEY",
  );
  await expectError(
    await request(admin, "POST", session, { ...input, scope: "admin" }),
    400,
    "VALIDATION_FAILED",
  );

  const responses = await Promise.all([
    request(admin, "POST", session, input),
    request(admin, "POST", session, { ...input, name: "Claude Desktop" }),
  ]);
  for (const response of responses) {
    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-request-id")).toBeTruthy();
  }
  const tokens = await Promise.all(
    responses.map(async (response) => IssuedApiCredentialSchema.parse(await response.json())),
  );
  expect(tokens[0].credential).toMatchObject({
    name: input.name,
    scope: "posts:draft:create",
    status: "active",
  });
  expect(tokens[0].token === tokens[1].token).toBe(false);

  const listed = await request(admin, "GET", session);
  expect(listed.headers.get("cache-control")).toBe("no-store");
  const text = await listed.text();
  expect(
    tokens.every(({ token }) => !text.includes(token) && !text.includes(hashDraftToken(token))),
  ).toBe(true);
  const list = ApiCredentialListSchema.parse(JSON.parse(text));
  expect(list.data).toEqual(
    expect.arrayContaining([expect.objectContaining({ id: legacy.id, name: null })]),
  );
  const page = ApiCredentialListSchema.parse(
    await (await request(admin + "?page=1&limit=1", "GET", session)).json(),
  );
  expect(page.data).toEqual(list.data.slice(0, 1));

  const [issued] = tokens;
  expect((await machine(issued.token, "via-admin-key")).status).toBe(201);
  const revoke = `${admin}/${issued.credential.id}/revoke`;
  expect(
    (await Promise.all([request(revoke, "POST", session), request(revoke, "POST", session)])).map(
      (r) => r.status,
    ),
  ).toEqual([204, 204]);
  await expectError(await machine(issued.token, "via-revoked-key"), 401, "INVALID_API_KEY");
  const revoked = ApiCredentialListSchema.parse(
    await (await request(admin, "GET", session)).json(),
  );
  expect(revoked.data.find(({ id }) => id === issued.credential.id)?.status).toBe("revoked");
  await expectError(
    await request(`${admin}/00000000-0000-4000-8000-000000000000/revoke`, "POST", session),
    404,
    "NOT_FOUND",
  );
});

it("shares a 30-attempt fixed window across API instances and leaves other callers independent", async () => {
  const primary = await credentials.issue(1);
  const other = await credentials.issue(1);
  await expectError(
    await machine(primary.token, "validation-counts", ""),
    400,
    "VALIDATION_FAILED",
  );
  const responses = await Promise.all(
    Array.from({ length: 36 }, (_, index) =>
      machine(primary.token, `window-${index}`, "body", index % 2 ? origin : otherOrigin),
    ),
  );
  expect(responses.filter(({ status }) => status === 201)).toHaveLength(29);
  const rejected = responses.filter(({ status }) => status === 429);
  expect(rejected).toHaveLength(7);
  await Promise.all(rejected.map((response) => expectError(response, 429, "RATE_LIMITED")));
  const created = await database.db
    .select({ slug: posts.slug })
    .from(posts)
    .where(sql`${posts.slug} LIKE 'window-%'`);
  expect(created).toHaveLength(29);
  expect((await machine(other.token, "independent-key")).status).toBe(201);
  expect((await request("/api/posts")).status).toBe(200);
  expect(
    (
      await request("/api/admin/posts", "POST", await login(), {
        title: "Admin",
        slug: "unlimited-admin",
        body: "body",
      })
    ).status,
  ).toBe(201);

  await database.db
    .update(apiCredentials)
    .set({ draftWindowStartedAt: sql`statement_timestamp() - interval '60 minutes'` })
    .where(eq(apiCredentials.id, primary.id));
  expect((await machine(primary.token, "after-window")).status).toBe(201);
  await database.db
    .update(apiCredentials)
    .set({ draftAttempts: 30, createdAt: new Date(0), expiresAt: new Date(1) })
    .where(eq(apiCredentials.id, primary.id));
  await expectError(await machine(primary.token, "expired-at-limit"), 401, "INVALID_API_KEY");
  await credentials.revoke(primary.id);
  await expectError(await machine(primary.token, "revoked-at-limit"), 401, "INVALID_API_KEY");
  const [record] = await database.db
    .select({ attempts: apiCredentials.draftAttempts })
    .from(apiCredentials)
    .where(eq(apiCredentials.id, primary.id));
  expect(record.attempts).toBe(30);
});

it("omits the issued secret and digest from request, database, and failure diagnostics", async () => {
  const session = await login();
  const debugApi = await createApi(database.url, { ...env, LOG_LEVEL: "debug" });
  try {
    await debugApi.listen(0, "127.0.0.1");
    const debugOrigin = await debugApi.getUrl();
    const printed: string[] = [];
    const capture = (value: string | Uint8Array) => {
      printed.push(value.toString());
      return true;
    };
    const stdout = vi.spyOn(process.stdout, "write").mockImplementation(capture);
    const stderr = vi.spyOn(process.stderr, "write").mockImplementation(capture);
    const issue = vi.spyOn(debugApi.get(ApiCredentialsRepository), "issue");
    try {
      const input = { name: "Diagnostic fixture", expiresInDays: 1 };
      const response = await request(admin, "POST", session, input, debugOrigin);
      expect(response.status).toBe(201);
      const { token } = IssuedApiCredentialSchema.parse(await response.json());
      const hash = hashDraftToken(token);
      const marker = "private-credential-issuance-failure";
      issue.mockRejectedValueOnce(new Error(`${marker} ${token} ${hash}`));
      const failure = await request(admin, "POST", session, input, debugOrigin);
      await expectError(failure.clone(), 500, "INTERNAL_ERROR");
      const body = await failure.text();
      const logs = printed.join("");
      expect(logs).toContain("apiCredentials.issue");
      expect(logs).toContain("http.exception");
      for (const secret of [token, hash, marker]) {
        expect(logs.includes(secret) || body.includes(secret)).toBe(false);
      }
    } finally {
      issue.mockRestore();
      stdout.mockRestore();
      stderr.mockRestore();
    }
  } finally {
    await debugApi.close();
  }
});
