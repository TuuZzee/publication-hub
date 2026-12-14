import { randomUUID } from "node:crypto";
import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const email = process.env.PH_E2E_ADMIN_EMAIL!;
export const password = process.env.PH_E2E_ADMIN_PASSWORD!;

export function navbarControl(page: Page, name: string) {
  return page.locator("summary").and(page.getByLabel(name, { exact: true }));
}

export async function signInFromPage(page: Page, korean = false) {
  await page.goto("/admin/login");
  await page.getByLabel(korean ? "이메일" : "Email").fill(email);
  await page.getByLabel(korean ? "비밀번호" : "Password").fill(password);
  await page.getByRole("button", { name: korean ? "로그인" : "Sign in", exact: true }).click();
  await expect(page).toHaveURL("/admin/posts");
}

type Draft = { id: string; updatedAt: string; status: "published" | "draft" };

export async function access(request: APIRequestContext, webOrigin: string, apiOrigin = webOrigin) {
  const sessionUrl = new URL("/api/auth/session", apiOrigin).href;
  let session = await (await request.get(sessionUrl)).json();
  if (!session.authenticated) {
    const login = await request.post(new URL("/api/auth/login", apiOrigin).href, {
      headers: { origin: webOrigin },
      data: { email, password },
    });
    expect(login.status()).toBe(200);
    session = await login.json();
  }
  const headers = { origin: webOrigin, "x-csrf-token": String(session.csrfToken) };
  return { headers, base: new URL("/api/admin/posts", apiOrigin).href };
}

export async function createFixtureDraft(page: Page, title: string, body = "# Fixture") {
  const { headers, base } = await access(page.request, new URL(page.url()).origin);
  const slug = `pr10-${randomUUID()}`;
  const response = await page.request.post(base, { headers, data: { title, body, slug } });
  expect(response.status()).toBe(201);
  const draft = (await response.json()) as Draft;
  return { ...draft, slug, path: `/admin/posts/${draft.id}` };
}

export async function removeFixtureDraft(
  request: APIRequestContext,
  webOrigin: string,
  id: string,
) {
  const { headers, base } = await access(request, webOrigin);
  const url = `${base}/${id}`;
  const response = await request.get(url);
  if (response.status() === 404) return;
  expect(response.status()).toBe(200);
  let post = (await response.json()) as Draft;
  if (post.status === "published") {
    const unpublish = await request.post(url + "/unpublish", {
      headers: { ...headers, "x-expected-updated-at": post.updatedAt },
    });
    expect(unpublish.status()).toBe(200);
    post = (await unpublish.json()) as Draft;
  }
  const deleted = await request.delete(url, {
    headers: { ...headers, "x-expected-updated-at": post.updatedAt },
  });
  expect(deleted.status()).toBe(204);
}
