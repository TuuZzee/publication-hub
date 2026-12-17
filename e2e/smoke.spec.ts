import { expect, test } from "@playwright/test";

test("the publishing homepage is reachable in Chromium", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Recent posts" })).toBeVisible();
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

test("serves the SVG favicon advertised by the App Router", async ({ page }) => {
  await page.goto("/");
  const icon = page.locator('link[rel="icon"][type="image/svg+xml"]');
  await expect(icon).toHaveAttribute("href", /^\/icon\.svg(\?|$)/);
  const response = await page.request.get(
    await icon.evaluate((link: HTMLLinkElement) => link.href),
  );
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("image/svg+xml");
  const svg = await response.text();
  expect(svg).toContain('fill="#17191c"');
  expect(svg).toContain('fill="#d96b28"');
});

test("keeps localized footer links accessible on short and narrow pages", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  for (const [path, theme, portfolio, repository] of [
    ["/?page=0", "light", "Portfolio", "GitHub"],
    ["/admin/login", "dark", "포트폴리오", "GitHub 저장소"],
  ] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto(path);
    const footer = page.getByRole("contentinfo");
    for (const [name, href] of [
      [portfolio, "https://tuuzzee.github.io/portfolio/"],
      [repository, "https://github.com/TuuZzee/publication-hub"],
    ] as const) {
      const link = footer.getByRole("link", { name, exact: true });
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute("href", href);
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(link).toHaveAttribute("rel", "noopener noreferrer");
      await expect(link.locator("svg")).toHaveAttribute("aria-hidden", "true");
    }
    expect(await footer.evaluate((node) => node.getBoundingClientRect().bottom)).toBeCloseTo(
      900,
      0,
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await page.evaluate(() => localStorage.setItem("publishing-hub.locale", "ko"));
  }
});
