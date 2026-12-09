import { randomBytes } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import {
  ApiErrorResponseSchema,
  AuthenticatedSessionSchema,
  PostListSchema,
  PostSchema,
  SessionStatusSchema,
} from "@publication-hub/contracts";
import { afterAll, beforeAll, expect, it } from "vitest";
import { AdminRepository } from "../src/auth/admin.repository.ts";
import { provisionAdmin } from "../src/auth/provision-admin.ts";
import { createApi } from "../src/bootstrap.ts";
import { DatabaseService } from "../src/database/database.module.ts";
import { applyMigrations } from "../src/database/migrations.ts";
import { adminUsers } from "../src/database/schema.ts";
import { createIsolatedDatabase } from "./isolated-database.ts";

const publicOrigin = "http://127.0.0.1:3100";
const email = "admin@example.test";
const password = "private fixture passphrase";
let database: Awaited<ReturnType<typeof createIsolatedDatabase>>;
let app: INestApplication;
let origin: string;

beforeAll(async () => {
  database = await createIsolatedDatabase();
  await applyMigrations(database);
  await provisionAdmin(new AdminRepository(new DatabaseService(database)), email, password);
  app = await createApi(database.url, {
    NODE_ENV: "test",
    SESSION_SECRET: randomBytes(32).toString("base64url"),
    PUBLIC_BASE_URL: publicOrigin,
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

async function error(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const { error } = ApiErrorResponseSchema.parse(await response.json());
  expect(error.code).toBe(code);
  expect(error.requestId).toBe(response.headers.get("x-request-id"));
  return error.message;
}
const post = {
  title: "Fixture post",
  slug: "fixture-post",
  summary: "Summary",
  body: "# Markdown\n",
};

function request(
  path: string,
  method = "GET",
  headers: Record<string, string> = {},
  body?: unknown,
) {
  return fetch(origin + path, {
    method,
    headers: body === undefined ? headers : { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function login(headers: Record<string, string> = {}) {
  const response = await request(
    "/api/auth/login",
    "POST",
    { origin: publicOrigin, ...headers },
    { email: " ADMIN@example.test ", password },
  );
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const cookieHeader = response.headers.getSetCookie()[0];
  expect(cookieHeader).toMatch(/^ph\.local\.sid=.*; Path=\/;.*HttpOnly.*SameSite=Lax/);
  const session = AuthenticatedSessionSchema.parse(await response.json());
  expect(session.administrator.email).toBe(email);
  return { cookie: cookieHeader.split(";")[0], token: session.csrfToken };
}

it("blocks anonymous admin routes, returns anonymous state without cookies and checks login origin", async () => {
  const session = await request("/api/auth/session");
  expect(session.headers.getSetCookie()).toEqual([]);
  expect(SessionStatusSchema.parse(await session.json())).toEqual({ authenticated: false });
  for (const [path, method] of [
    ["/api/admin/posts", "GET"],
    ["/api/admin/posts", "POST"],
    ["/api/admin/posts/id", "GET"],
    ["/api/admin/posts/id", "PATCH"],
    ["/api/admin/posts/id", "DELETE"],
    ["/api/admin/posts/id/publish", "POST"],
    ["/api/admin/posts/id/unpublish", "POST"],
  ]) {
    await error(
      await request(path, method, { Authorization: "Bearer fixture", "x-admin-id": "fixture" }),
      401,
      "AUTH_REQUIRED",
    );
  }
  for (const headers of [
    {},
    { origin: "http://wrong.example.test" },
    { origin: publicOrigin, "sec-fetch-site": "cross-site" },
  ] as Record<string, string>[]) {
    await error(
      await request("/api/auth/login", "POST", headers, { email, password }),
      403,
      "CSRF_INVALID",
    );
  }
});

it("returns identical errors for wrong passwords and unknown emails", async () => {
  const known = await error(
    await request(
      "/api/auth/login",
      "POST",
      { origin: publicOrigin },
      { email, password: "wrong" },
    ),
    401,
    "INVALID_CREDENTIALS",
  );
  const unknown = await error(
    await request(
      "/api/auth/login",
      "POST",
      { origin: publicOrigin },
      { email: "missing@example.test", password: "wrong" },
    ),
    401,
    "INVALID_CREDENTIALS",
  );
  expect(known).toEqual(unknown);
});

it("rotates cookie and CSRF state, persists the session, and rejects logout replay", async () => {
  const first = await login();
  const second = await login({ cookie: first.cookie });
  expect(second.cookie === first.cookie).toBe(false);
  expect(second.token === first.token).toBe(false);
  await error(
    await request("/api/admin/posts", "GET", { cookie: first.cookie }),
    401,
    "AUTH_REQUIRED",
  );
  const state = await request("/api/auth/session", "GET", { cookie: second.cookie });
  expect(AuthenticatedSessionSchema.parse(await state.json()).csrfToken).toBe(second.token);
  const headers = { cookie: second.cookie, origin: publicOrigin, "x-csrf-token": second.token };
  const loggedOut = await request("/api/auth/logout", "POST", headers);
  expect(loggedOut.status).toBe(204);
  expect(loggedOut.headers.getSetCookie()[0]).toMatch(
    /^ph\.local\.sid=; Path=\/;.*HttpOnly.*SameSite=Lax/,
  );
  await error(await request("/api/admin/posts", "GET", headers), 401, "AUTH_REQUIRED");
});

it("enforces CSRF and revision checks for authenticated lifecycle mutations", async () => {
  const { cookie, token } = await login();
  const headers = { cookie, origin: publicOrigin, "x-csrf-token": token };
  const base = "/api/admin/posts";
  for (const rejected of [
    { cookie, origin: publicOrigin },
    { ...headers, "x-csrf-token": "A".repeat(43) },
    { ...headers, origin: "http://wrong.example.test" },
    { ...headers, "sec-fetch-site": "same-site" },
  ])
    await error(
      await request(base, "POST", rejected as Record<string, string>, post),
      403,
      "CSRF_INVALID",
    );

  const created = await request(base, "POST", headers, post);
  expect(created.status).toBe(201);
  expect(created.headers.get("cache-control")).toBe("no-store");
  const draft = PostSchema.parse(await created.json());
  const path = base + "/" + draft.id;
  await error(await request(base, "POST", headers, post), 409, "SLUG_CONFLICT");
  await error(await request("/api/posts/" + draft.slug), 404, "POST_NOT_FOUND");
  await error(
    await request(base + "/00000000-0000-4000-8000-000000000001", "GET", headers),
    404,
    "POST_NOT_FOUND",
  );
  expect(PostSchema.parse(await (await request(path, "GET", headers)).json()).body).toBe(post.body);
  await error(await request(path, "PATCH", headers, { summary: null }), 400, "VALIDATION_FAILED");
  await error(
    await request(path, "DELETE", { ...headers, "x-expected-updated-at": "invalid" }),
    400,
    "VALIDATION_FAILED",
  );
  const revision = { ...headers, "x-expected-updated-at": draft.updatedAt };
  await error(
    await request(path, "PATCH", revision, { slug: "changed" }),
    400,
    "VALIDATION_FAILED",
  );
  const edits = await Promise.all([
    request(path, "PATCH", revision, { summary: null }),
    request(path, "PATCH", revision, { summary: null, title: "Second edit" }),
  ]);
  expect(edits.map((result) => result.status).sort()).toEqual([200, 409]);
  await error(
    edits.find((result) => result.status === 409)!,
    409,
    "POST_STATE_CONFLICT",
  );
  const changed = PostSchema.parse(await edits.find((result) => result.status === 200)!.json());
  expect(changed.summary).toBeNull();
  expect(changed.slug).toBe(draft.slug);

  const published = PostSchema.parse(
    await (
      await request(path + "/publish", "POST", {
        ...headers,
        "x-expected-updated-at": changed.updatedAt,
      })
    ).json(),
  );
  const publishedRevision = { ...headers, "x-expected-updated-at": published.updatedAt };
  await error(
    await request(path, "PATCH", publishedRevision, { title: "Blocked" }),
    409,
    "POST_STATE_CONFLICT",
  );
  await error(await request(path, "DELETE", publishedRevision), 409, "POST_STATE_CONFLICT");
  expect((await request("/api/posts/" + draft.slug)).status).toBe(200);

  const second = await request(base, "POST", headers, { ...post, slug: "second-draft" });
  expect(second.status).toBe(201);
  const list = PostListSchema.parse(
    await (await request(base + "?limit=2", "GET", headers)).json(),
  );
  expect(list.data.map(({ status }) => status)).toEqual(["draft", "published"]);
  expect(list.pagination.total).toBe(2);

  const unpublished = PostSchema.parse(
    await (await request(path + "/unpublish", "POST", publishedRevision)).json(),
  );
  expect(unpublished.publishedAt).toBeNull();
  await error(await request("/api/posts/" + draft.slug), 404, "POST_NOT_FOUND");
  expect(
    (await request(path, "DELETE", { ...headers, "x-expected-updated-at": unpublished.updatedAt }))
      .status,
  ).toBe(204);
});

it("rejects expired and invalidated administrator identities", async () => {
  const active = await login();
  await database.pool.query("UPDATE user_sessions SET expire = now() - interval '1 second'");
  await error(
    await request("/api/admin/posts", "GET", { cookie: active.cookie }),
    401,
    "AUTH_REQUIRED",
  );
  const next = await login();
  await database.db.delete(adminUsers);
  await error(
    await request("/api/admin/posts", "GET", { cookie: next.cookie }),
    401,
    "AUTH_REQUIRED",
  );
  await provisionAdmin(new AdminRepository(new DatabaseService(database)), email, password);
});

it("rate-limits failures regardless of email or forwarding headers", async () => {
  const fresh = await createApi(database.url, {
    NODE_ENV: "test",
    SESSION_SECRET: randomBytes(32).toString("base64url"),
    PUBLIC_BASE_URL: publicOrigin,
  });
  try {
    await fresh.listen(0, "127.0.0.1");
    const url = (await fresh.getUrl()) + "/api/auth/login";
    for (let attempt = 0; attempt < 6; attempt++) {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          origin: publicOrigin,
          "content-type": "application/json",
          "x-forwarded-for": `192.0.2.${attempt}`,
        },
        body: JSON.stringify({ email: `missing-${attempt}@example.test`, password: "wrong" }),
      });
      await error(
        response,
        attempt === 5 ? 429 : 401,
        attempt === 5 ? "RATE_LIMITED" : "INVALID_CREDENTIALS",
      );
    }
  } finally {
    await fresh.close();
  }
});

it("requires HTTPS via the exact trusted peer for production login", async () => {
  if ((await database.db.select().from(adminUsers)).length === 0) {
    await provisionAdmin(new AdminRepository(new DatabaseService(database)), email, password);
  }
  for (const proxy of ["127.0.0.2", "127.0.0.1"]) {
    const secure = await createApi(database.url, {
      NODE_ENV: "production",
      SESSION_SECRET: randomBytes(32).toString("base64url"),
      PUBLIC_BASE_URL: "https://example.test",
      TRUSTED_PROXY_IP: proxy,
    });
    try {
      await secure.listen(0, "127.0.0.1");
      const url = (await secure.getUrl()) + "/api/auth/login";
      const response = await fetch(url, {
        method: "POST",
        headers: {
          origin: "https://example.test",
          "content-type": "application/json",
          "x-forwarded-proto": "https",
          "x-forwarded-for": "127.0.0.2",
        },
        body: JSON.stringify({ email, password }),
      });
      if (proxy === "127.0.0.2") await error(response, 403, "CSRF_INVALID");
      else {
        expect(response.status).toBe(200);
        expect(response.headers.getSetCookie()[0]).toMatch(
          /^__Host-ph\.sid=.*; Path=\/;.*HttpOnly.*Secure.*SameSite=Lax/,
        );
      }
    } finally {
      await secure.close();
    }
  }
});
