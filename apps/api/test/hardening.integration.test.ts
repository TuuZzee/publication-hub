import "reflect-metadata";
import { randomBytes } from "node:crypto";
import { request as httpRequest } from "node:http";
import { Controller, Get, HttpException } from "@nestjs/common";
import { ApiErrorResponseSchema } from "@publication-hub/contracts";
import pg from "pg";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createApi } from "../src/bootstrap.ts";
import { DatabaseService } from "../src/database/database.module.ts";
import { applyMigrations } from "../src/database/migrations.ts";
import { createOpenApiDocument } from "../src/openapi/document.ts";
import { createIsolatedDatabase } from "./isolated-database.ts";

const marker = "pr07-private";
const sessionEnv = { SESSION_SECRET: randomBytes(32).toString("base64url") };
const forwarded = {
  authorization: `Bearer ${marker}-authorization`,
  forwarded: "for=127.0.0.1",
  "x-forwarded-for": "127.0.0.1",
};

let entered: () => void;
let release: () => void;

@Controller("hardening-fixture")
class HardeningFixture {
  @Get("fail/:token")
  fail() {
    throw new pg.DatabaseError(`${marker}-sql`, 0, "error");
  }

  @Get("rejected")
  rejected() {
    throw new HttpException(`${marker}-framework`, 418);
  }

  @Get("hold")
  async hold() {
    await new Promise<void>((resolve) => {
      release = resolve;
      entered();
    });
    return { ok: true };
  }
}

let database: Awaited<ReturnType<typeof createIsolatedDatabase>>;

beforeAll(async () => {
  database = await createIsolatedDatabase();
  await applyMigrations(database);
});

afterAll(async () => database?.dispose());

async function withApi(
  env: NodeJS.ProcessEnv,
  verify: (origin: string, app: Awaited<ReturnType<typeof createApi>>) => Promise<void>,
  fixture?: typeof HardeningFixture,
) {
  const app = await createApi(database.url, { ...sessionEnv, ...env }, fixture);
  try {
    await app.listen(0, "127.0.0.1");
    await verify(await app.getUrl(), app);
  } finally {
    await app.close();
  }
}

async function expectError(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const body = await response.text();
  expect(body).not.toContain(marker);
  expect(ApiErrorResponseSchema.parse(JSON.parse(body)).error).toMatchObject({
    code,
    requestId: response.headers.get("x-request-id"),
  });
}

interface RecordLine {
  level: string;
  timestamp: number;
  message: { event?: string; requestId?: string; route?: string; operation?: string };
}

async function captureJsonLogs(run: (records: () => RecordLine[]) => Promise<void>) {
  const lines: string[] = [];
  const collect = (value: string | Uint8Array) => {
    lines.push(value.toString());
    return true;
  };
  const stdout = vi.spyOn(process.stdout, "write").mockImplementation(collect);
  const stderr = vi.spyOn(process.stderr, "write").mockImplementation(collect);
  try {
    await run(() =>
      lines.flatMap((line) =>
        line
          .trim()
          .split("\n")
          .map((item) => JSON.parse(item)),
      ),
    );
  } finally {
    stdout.mockRestore();
    stderr.mockRestore();
  }
  expect(lines.join("")).not.toContain(marker);
}

it("emits safe correlated JSON for success, HTTP failures, database failures and an interrupted response", async () => {
  await captureJsonLogs(async (records) => {
    await withApi(
      {
        NODE_ENV: "production",
        PUBLIC_BASE_URL: "https://example.test",
        TRUSTED_PROXY_IP: "127.0.0.1",
        LOG_LEVEL: "debug",
      },
      async (origin, app) => {
        const headers = {
          "x-request-id": `${marker}-caller-id`,
          "x-csrf-token": `${marker}-csrf`,
          "content-type": "application/json",
          cookie: `__Host-ph.sid=${marker}-cookie`,
          authorization: forwarded.authorization,
        };
        const list = await fetch(`${origin}/api/posts?limit=10`, { headers });
        expect(list.status).toBe(200);
        const requestId = list.headers.get("x-request-id");
        expect(requestId).toMatch(/^[a-f0-9-]{36}$/);
        expect(list.headers.get("referrer-policy")).toBe("no-referrer");
        expect(list.headers.get("x-content-type-options")).toBe("nosniff");
        expect(list.headers.has("x-powered-by")).toBe(false);
        expect(list.headers.get("content-type")).toMatch(/^application\/json/);
        await list.json();
        const invalid = await fetch(`${origin}/api/auth/login?marker=${marker}-query`, {
          method: "POST",
          headers: { ...headers, origin: "https://example.test", "x-forwarded-proto": "https" },
          body: JSON.stringify({ email: `${marker}-email`, password: `${marker}-password` }),
        });
        await expectError(invalid, 400, "VALIDATION_FAILED");
        const unknown = await fetch(`${origin}/api/auth/login`, {
          method: "POST",
          headers: { ...headers, origin: "https://example.test", "x-forwarded-proto": "https" },
          body: JSON.stringify({
            email: `${marker}-email@example.test`,
            password: `${marker}-password`,
          }),
        });
        await expectError(unknown, 401, "INVALID_CREDENTIALS");
        const unauthorized = await fetch(`${origin}/api/admin/posts`, { headers });
        await expectError(unauthorized, 401, "AUTH_REQUIRED");
        const failed = await fetch(`${origin}/api/hardening-fixture/fail/${marker}-path`);
        await expectError(failed, 500, "INTERNAL_ERROR");
        await expectError(
          await fetch(`${origin}/api/hardening-fixture/rejected`),
          418,
          "REQUEST_REJECTED",
        );
        await expectError(await fetch(`${origin}/api/${marker}-unmatched`), 404, "NOT_FOUND");

        const poolQuery = vi
          .spyOn(app.get(DatabaseService).pool, "query")
          .mockRejectedValue(new pg.DatabaseError(`${marker}-db-connectivity`, 0, "error"));
        let readinessId: string | null;
        try {
          const unavailable = await fetch(`${origin}/internal/health/ready`);
          await expectError(unavailable, 503, "SERVICE_UNAVAILABLE");
          readinessId = unavailable.headers.get("x-request-id");
          expect(poolQuery).toHaveBeenCalledWith({ text: "SELECT 1", query_timeout: 1_000 });
          const liveness = await fetch(`${origin}/api/health/live`);
          expect(liveness.status).toBe(200);
          expect(await liveness.json()).toEqual({ status: "ok" });
          expect(poolQuery).toHaveBeenCalledTimes(1);
        } finally {
          poolQuery.mockRestore();
        }

        const reached = new Promise<void>((resolve) => {
          entered = resolve;
        });
        const client = httpRequest(`${origin}/api/hardening-fixture/hold`);
        client.on("error", () => undefined);
        client.end();
        await reached;
        try {
          client.destroy();
          await vi.waitFor(() => {
            expect(
              records().filter(({ message }) => message.route === "/api/hardening-fixture/hold"),
            ).toEqual([
              expect.objectContaining({
                message: expect.objectContaining({
                  event: "http.request",
                  outcome: "failure",
                  interrupted: true,
                  status: null,
                }),
              }),
            ]);
          });
        } finally {
          release();
        }

        const output = records();
        expect(output).toContainEqual(
          expect.objectContaining({
            level: "log",
            timestamp: expect.any(Number),
            message: expect.objectContaining({
              event: "http.request",
              requestId,
              method: "GET",
              route: "/api/posts",
              status: 200,
              durationMs: expect.any(Number),
              outcome: "success",
              interrupted: false,
            }),
          }),
        );
        expect(output).toContainEqual(
          expect.objectContaining({
            level: "debug",
            message: expect.objectContaining({
              event: "database.operation",
              requestId,
              operation: "posts.listPublished",
              durationMs: expect.any(Number),
              outcome: "success",
            }),
          }),
        );
        expect(output).toContainEqual(
          expect.objectContaining({
            level: "debug",
            message: expect.objectContaining({
              event: "database.operation",
              requestId: readinessId,
              operation: "database.readiness",
              outcome: "failure",
              errorCategory: "database",
            }),
          }),
        );
        expect(output).toContainEqual(
          expect.objectContaining({
            level: "error",
            message: expect.objectContaining({
              event: "http.exception",
              requestId: failed.headers.get("x-request-id"),
              route: "/api/hardening-fixture/fail/:token",
              status: 500,
              errorCategory: "database",
            }),
          }),
        );
        expect(output).toContainEqual(
          expect.objectContaining({
            level: "debug",
            message: expect.objectContaining({
              event: "database.operation",
              requestId: unknown.headers.get("x-request-id"),
              operation: "auth.findCredentials",
              outcome: "success",
            }),
          }),
        );
        for (const response of [invalid, unauthorized, failed]) {
          expect(
            output.filter(
              ({ message }) =>
                message.event === "http.request" &&
                message.requestId === response.headers.get("x-request-id"),
            ),
          ).toEqual([
            expect.objectContaining({
              message: expect.objectContaining({ status: response.status, outcome: "failure" }),
            }),
          ]);
        }
      },
      HardeningFixture,
    );
  });
});

it("logs allowlisted client types without recording request header values", async () => {
  await captureJsonLogs(async (records) => {
    await withApi(
      { NODE_ENV: "production", PUBLIC_BASE_URL: "https://example.test", LOG_LEVEL: "info" },
      async (origin) => {
        for (const [route, header, client] of [
          ["/api/auth/session", "web-browser", "web-browser"],
          ["/api/auth/session", "web-server", "web-server"],
          ["/api/posts", "mcp", "mcp"],
          ["/api/posts", undefined, "unknown"],
          ["/api/posts", marker, "unknown"],
          ["/api/posts", "web-server, mcp", "unknown"],
        ]) {
          const response = await fetch(origin + route, {
            headers: header ? { "x-publication-hub-client": header } : undefined,
          });
          expect(response.status).toBe(200);
          await response.json();
          const requestId = response.headers.get("x-request-id");
          expect(records().map(({ message }) => message)).toContainEqual(
            expect.objectContaining({ event: "http.request", requestId, route, client }),
          );
        }
      },
    );
  });
});

it("logs request completion at info and withholds debug records and production docs", async () => {
  await captureJsonLogs(async (records) => {
    await withApi(
      { NODE_ENV: "production", PUBLIC_BASE_URL: "https://example.test", LOG_LEVEL: "info" },
      async (origin) => {
        const list = await fetch(`${origin}/api/posts`);
        expect(list.status).toBe(200);
        await list.json();
        for (const path of ["/api/docs", "/api/openapi.json", "/api/docs-assets/init.js"]) {
          await expectError(await fetch(origin + path), 404, "NOT_FOUND");
        }
        expect(records().some(({ message }) => message.event === "http.request")).toBe(true);
        expect(records().some(({ level }) => level === "debug")).toBe(false);
      },
    );
  });
});

it("serves the current spec and allowlisted Swagger assets only when enabled", async () => {
  await withApi(
    { NODE_ENV: "test", PUBLIC_BASE_URL: "http://127.0.0.1:3100", ENABLE_API_DOCS: "true" },
    async (origin) => {
      const spec = await fetch(`${origin}/api/openapi.json`);
      expect(spec.status).toBe(200);
      expect(spec.headers.get("content-type")).toMatch(/^application\/json/);
      expect(spec.headers.get("cache-control")).toBe("no-store");
      expect(await spec.json()).toEqual(createOpenApiDocument());
      const docs = await fetch(`${origin}/api/docs`);
      expect(docs.status).toBe(200);
      expect(docs.headers.get("content-type")).toMatch(/^text\/html/);
      expect(docs.headers.get("content-security-policy")).toContain("script-src 'self'");
      expect(await docs.text()).toContain("/api/docs-assets/init.js");
      for (const [asset, mime] of [
        ["swagger-ui.css", "text/css"],
        ["swagger-ui-bundle.js", "javascript"],
        ["init.js", "javascript"],
      ]) {
        const res = await fetch(`${origin}/api/docs-assets/${asset}`);
        expect(res.status).toBe(200);
        expect(res.headers.get("content-type")).toContain(mime);
        expect(res.headers.get("cache-control")).toBe("no-store");
        await res.arrayBuffer();
      }
      await expectError(await fetch(`${origin}/api/docs-assets/package.json`), 404, "NOT_FOUND");
      const ready = await fetch(`${origin}/internal/health/ready`);
      expect(ready.status).toBe(200);
      expect(await ready.json()).toEqual({ status: "ok" });
      expect(ready.headers.get("cache-control")).toBe("no-store");
      await expectError(
        await fetch(`${origin}/internal/health/ready`, { headers: forwarded }),
        404,
        "NOT_FOUND",
      );
      await expectError(
        await fetch(`${origin}/api/health/ready`, { headers: forwarded }),
        404,
        "NOT_FOUND",
      );
    },
  );
});
