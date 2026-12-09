import { expect, test } from "@playwright/test";

test("the publishing homepage is reachable in Chromium", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Publishing Hub" })).toBeVisible();
});

test("NestJS serves its liveness route at the configured port", async ({ request }, testInfo) => {
  const apiOrigin = String(testInfo.config.metadata.apiOrigin);
  const response = await request.get(`${apiOrigin}/api/health/live`);
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
});

test("Next.js forwards /api/health/live through the public origin", async ({ request }) => {
  const response = await request.get("/api/health/live");
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
});

test("Next.js forwards the public post reads to NestJS", async ({ request }) => {
  const list = await request.get("/api/posts?limit=1");
  expect(list.status()).toBe(200);
  expect(list.headers()["cache-control"]).toBe("no-store");
  expect(await list.json()).toMatchObject({
    data: expect.any(Array),
    pagination: { page: 1, limit: 1, total: expect.any(Number) },
  });

  const detail = await request.get("/api/posts/pr-05-routing-smoke-missing");
  expect(detail.status()).toBe(404);
  expect(detail.headers()["cache-control"]).toBe("no-store");
  expect(await detail.json()).toMatchObject({
    error: { code: "POST_NOT_FOUND", requestId: detail.headers()["x-request-id"] },
  });
});

test("Swagger UI renders the generated OpenAPI document through the same-origin rewrite", async ({
  page,
}) => {
  const spec = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/api/openapi.json",
  );
  const docs = await page.goto("/api/docs");
  expect(docs?.status()).toBe(200);
  const response = await spec;
  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({
    openapi: "3.1.0",
    paths: { "/api/admin/posts": expect.any(Object) },
  });
  await expect(page.locator(".swagger-ui .info .title")).toContainText("Publishing Hub");
});

test("private readiness is reachable directly and denied through the public origin", async ({
  request,
}, testInfo) => {
  const apiOrigin = String(testInfo.config.metadata.apiOrigin);
  const ready = await request.get(`${apiOrigin}/internal/health/ready`);
  expect(ready.status()).toBe(200);
  expect(await ready.json()).toEqual({ status: "ok" });
  for (const path of ["/internal/health/ready", "/api/health/ready"]) {
    expect((await request.get(path)).status()).toBe(404);
    const publicProbe = await request.get(path, {
      headers: { "x-forwarded-for": "127.0.0.1", authorization: "Bearer spoof" },
    });
    expect(publicProbe.status()).toBe(404);
  }
});
