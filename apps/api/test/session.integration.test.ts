import { randomBytes } from "node:crypto";
import { ApiErrorResponseSchema } from "@publication-hub/contracts";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createApi } from "../src/bootstrap.ts";
import { applyMigrations } from "../src/database/migrations.ts";
import { SessionFixtureController } from "../src/session/fixture.controller.ts";
import { createIsolatedDatabase } from "./isolated-database.ts";

let database: Awaited<ReturnType<typeof createIsolatedDatabase>>;
const localOrigin = "http://127.0.0.1:3100";
const publicOrigin = "https://publishing.example.test";

beforeAll(async () => {
  database = await createIsolatedDatabase();
  await applyMigrations(database);
});
afterAll(async () => {
  await database?.dispose();
});

async function runApi(
  origin: string,
  options: { proxyIp?: string; webProxySecret?: string; fixture?: boolean } = {},
) {
  const app = await createApi(
    database.url,
    {
      PUBLIC_BASE_URL: origin,
      SESSION_SECRET: randomBytes(32).toString("base64url"),
      NODE_ENV: origin.startsWith("https:") ? "production" : "test",
      TRUSTED_PROXY_IP: options.proxyIp,
      WEB_PROXY_SECRET: options.webProxySecret,
    },
    options.fixture === false ? undefined : SessionFixtureController,
  );
  try {
    await app.listen(0, "127.0.0.1");
    const url = `${await app.getUrl()}/api/session-fixture`;
    return { request: (init?: RequestInit) => fetch(url, init), close: () => app.close() };
  } catch (error) {
    await app.close();
    throw error;
  }
}

async function expectError(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  const { error } = ApiErrorResponseSchema.parse(await response.json());
  expect(error.code).toBe(code);
  expect(error.requestId).toMatch(/^[a-f0-9-]{36}$/);
  expect(response.headers.get("x-request-id")).toBe(error.requestId);
  expect(response.headers.get("cache-control")).toBe("no-store");
}

async function issue(
  request: (init?: RequestInit) => Promise<Response>,
  headers: Record<string, string>,
) {
  const response = await request({ method: "POST", headers });
  expect(response.status).toBe(201);
  const cookie = response.headers.getSetCookie()[0]?.split(";")[0];
  if (!cookie) throw new Error("Expected the session cookie.");
  const { csrfToken } = (await response.json()) as { csrfToken: string };
  return { cookie, csrfToken };
}

it("persists a regenerated session, invalidates old IDs and rejects expired rows", async () => {
  const api = await runApi(localOrigin);
  try {
    await expectError(await api.request(), 401, "AUTH_REQUIRED");
    const first = await issue(api.request, { origin: localOrigin });
    expect((await api.request({ headers: { cookie: first.cookie } })).status).toBe(200);
    const second = await issue(api.request, {
      origin: localOrigin,
      cookie: first.cookie,
      "x-csrf-token": first.csrfToken,
    });
    expect(first.cookie === second.cookie).toBe(false);
    await expectError(
      await api.request({ headers: { cookie: first.cookie } }),
      401,
      "AUTH_REQUIRED",
    );
    const stored = await database.pool.query(
      "SELECT 1 FROM user_sessions WHERE sess->'fixture'->>'csrfToken' = $1 AND expire > now()",
      [second.csrfToken],
    );
    expect(stored.rowCount).toBe(1);
    await database.pool.query(
      "UPDATE user_sessions SET expire = now() - interval '1 second' WHERE sess->'fixture'->>'csrfToken' = $1",
      [second.csrfToken],
    );
    await expectError(
      await api.request({ headers: { cookie: second.cookie } }),
      401,
      "AUTH_REQUIRED",
    );
    const third = await issue(api.request, { origin: localOrigin });
    const removed = await api.request({
      method: "DELETE",
      headers: { origin: localOrigin, cookie: third.cookie, "x-csrf-token": third.csrfToken },
    });
    expect(removed.status).toBe(204);
    await expectError(
      await api.request({ headers: { cookie: third.cookie } }),
      401,
      "AUTH_REQUIRED",
    );
    const row = await database.pool.query(
      "SELECT 1 FROM user_sessions WHERE sess->'fixture'->>'csrfToken' = $1",
      [third.csrfToken],
    );
    expect(row.rowCount).toBe(0);
  } finally {
    await api.close();
  }
});

it("rejects spoofed forwarding when the socket is not the configured proxy", async () => {
  const api = await runApi(publicOrigin, { proxyIp: "127.0.0.2" });
  try {
    const response = await api.request({
      method: "POST",
      headers: {
        origin: publicOrigin,
        "x-forwarded-proto": "https",
        "x-forwarded-for": "127.0.0.2",
      },
    });
    await expectError(response, 403, "CSRF_INVALID");
    expect(response.headers.getSetCookie()).toHaveLength(0);
  } finally {
    await api.close();
  }
});

it("requires the fixed HTTPS origin and protocol and issues the production cookie attributes", async () => {
  const api = await runApi(publicOrigin, { proxyIp: "127.0.0.1" });
  try {
    const badHeaders: Record<string, string>[] = [
      { origin: publicOrigin },
      { origin: publicOrigin, "x-forwarded-proto": "http" },
      { origin: publicOrigin, "x-forwarded-proto": "https,http" },
      {
        origin: "https://foreign.example.test",
        "x-forwarded-proto": "https",
        "x-forwarded-host": "foreign.example.test",
      },
      { origin: publicOrigin, "x-forwarded-proto": "https", "sec-fetch-site": "same-site" },
    ];
    for (const headers of badHeaders) {
      await expectError(await api.request({ method: "POST", headers }), 403, "CSRF_INVALID");
    }
    const response = await api.request({
      method: "POST",
      headers: { origin: publicOrigin, "x-forwarded-proto": "https" },
    });
    expect(response.status).toBe(201);
    const cookie = response.headers
      .getSetCookie()
      .join(";")
      .split(";")
      .map((part) => part.trim());
    expect(cookie[0]?.startsWith("__Host-ph.sid=")).toBe(true);
    expect(cookie).toEqual(
      expect.arrayContaining(["Secure", "HttpOnly", "SameSite=Lax", "Path=/"]),
    );
    expect(cookie.some((part) => part.startsWith("Domain="))).toBe(false);
    expect(cookie.some((part) => part.startsWith("Expires="))).toBe(true);
  } finally {
    await api.close();
  }
});

it("does not mount the fixture in the normal production application", async () => {
  const api = await runApi(publicOrigin, { fixture: false });
  try {
    expect((await api.request({ method: "POST", headers: { origin: publicOrigin } })).status).toBe(
      404,
    );
    expect((await api.request()).status).toBe(404);
  } finally {
    await api.close();
  }
});

it("rejects missing CSRF and origin headers and sanitizes JSON parser errors", async () => {
  const api = await runApi(localOrigin);
  try {
    const session = await issue(api.request, { origin: localOrigin });
    const rejected: Record<string, string>[] = [
      { origin: localOrigin, cookie: session.cookie },
      { cookie: session.cookie, "x-csrf-token": session.csrfToken },
      { origin: localOrigin, cookie: session.cookie, "x-csrf-token": "A".repeat(43) },
    ];

    for (const headers of rejected) {
      await expectError(await api.request({ method: "PATCH", headers }), 403, "CSRF_INVALID");
    }

    const malformed = await api.request({
      method: "PATCH",
      headers: {
        origin: localOrigin,
        cookie: session.cookie,
        "x-csrf-token": session.csrfToken,
        "content-type": "application/json",
      },
      body: '{"marker": malformed-private-input}',
    });
    expect(malformed.status).toBe(400);
    expect(await malformed.json()).toEqual({
      error: {
        code: "VALIDATION_FAILED",
        message: "Invalid request",
        requestId: expect.stringMatching(/^[a-f0-9-]{36}$/),
      },
    });
  } finally {
    await api.close();
  }
});

it("requires the private Web proof for HTTPS sessions and preserves CSRF protection", async () => {
  const webProxySecret = randomBytes(32).toString("base64url");
  const api = await runApi(publicOrigin, { webProxySecret });
  try {
    const origin = publicOrigin;
    const claimedTls = { origin, "x-forwarded-proto": "https" };
    for (const headers of [claimedTls, { ...claimedTls, "x-ph-web-proxy": "untrusted-fixture" }]) {
      const response = await api.request({ method: "POST", headers });
      await expectError(response, 403, "CSRF_INVALID");
      expect(response.headers.getSetCookie()).toHaveLength(0);
    }
    const proof = { "x-ph-web-proxy": webProxySecret };
    const response = await api.request({ method: "POST", headers: { origin, ...proof } });
    expect(response.status).toBe(201);
    const cookieHeader = response.headers.getSetCookie()[0];
    expect(cookieHeader).toMatch(/^__Host-ph\.sid=.*; Secure;/);
    const cookie = cookieHeader.split(";")[0];
    const { csrfToken } = (await response.json()) as { csrfToken: string };
    expect((await api.request({ headers: { cookie } })).status).toBe(200);
    await expectError(
      await api.request({ method: "DELETE", headers: { origin, cookie, ...proof } }),
      403,
      "CSRF_INVALID",
    );
    expect(
      (
        await api.request({
          method: "DELETE",
          headers: { origin, cookie, "x-csrf-token": csrfToken, ...proof },
        })
      ).status,
    ).toBe(204);
    await expectError(await api.request({ headers: { cookie } }), 401, "AUTH_REQUIRED");
  } finally {
    await api.close();
  }
});
