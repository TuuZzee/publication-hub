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
