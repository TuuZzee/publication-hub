import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("creates a private draft through the public rewrite with Bearer authentication", async ({
  request,
  page,
}) => {
  const token = process.env.PH_E2E_DRAFT_TOKEN;
  if (!token) throw new Error("The machine credential fixture is missing.");
  const slug = `integration-${randomUUID()}`;
  const response = await request.post("/api/integrations/drafts", {
    headers: { authorization: `Bearer ${token}` },
    data: { slug, title: "Integration draft", body: "Private fixture content" },
  });
  expect(response.status()).toBe(201);
  expect(response.headers()["cache-control"]).toBe("no-store");
  expect(response.headers()["x-request-id"]).toBeTruthy();
  expect(response.headers()["set-cookie"]).toBeUndefined();
  expect(await response.json()).toMatchObject({
    slug,
    status: "draft",
    publishedAt: null,
  });
  expect((await request.get(`/api/posts/${slug}`)).status()).toBe(404);
  expect((await page.goto(`/posts/${slug}`))?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(page.getByText("Private fixture content")).toHaveCount(0);
});
