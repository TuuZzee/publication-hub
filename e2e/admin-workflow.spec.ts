import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { removeFixtureDraft } from "./admin-fixture";

const email = process.env.PH_E2E_ADMIN_EMAIL!;
const password = process.env.PH_E2E_ADMIN_PASSWORD!;

async function login(page: Page) {
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Manage posts" })).toBeVisible();
}

test("guards private pages and renders an unavailable API as an error", async ({
  request,
  page,
}, info) => {
  await page.goto("/");
  await expect(page.locator('summary[aria-label="Account"]')).toHaveCount(0);
  for (const path of [
    "/admin/posts",
    "/admin/posts/new",
    "/admin/posts/fdb6a88d-3efc-47d8-b4ba-a1f7cb9d347b",
  ]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(307);
    expect(response.headers().location).toBe("/admin/login");
    expect(await response.text()).not.toContain("Private draft fixture");
  }
  await page.goto(new URL("/admin/posts", String(info.config.metadata.unavailableOrigin)).href);
  await expect(
    page.getByRole("alert").filter({ hasText: "temporarily unavailable" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Administrator sign-in" })).toBeHidden();
});

test("signs in through the real API and manages a draft through its full lifecycle", async ({
  page,
  context,
}) => {
  const nativeSubmissions: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/admin/login") {
      nativeSubmissions.push(request.url());
    }
  });
  let releaseScripts = () => {};
  const scripts = new Promise<void>((resolve) => {
    releaseScripts = resolve;
  });
  await page.route("**/_next/static/**/*.js*", async (route) => {
    await scripts;
    await route.continue();
  });
  try {
    await page.goto("/admin/login?next=https%3A%2F%2Fexample.test", { waitUntil: "commit" });
    await expect(page.getByRole("button", { name: "Sign in" })).toBeDisabled();
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("incorrect-fixture-password");
    await page.getByLabel("Password").press("Enter");
    await expect(page.getByRole("button", { name: "Sign in" })).toBeDisabled();
  } finally {
    releaseScripts();
  }
  await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
  await expect(page.getByLabel("Email")).toHaveValue(email);
  await expect(page.getByLabel("Password")).toHaveValue("incorrect-fixture-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "The sign-in details are incorrect." }),
  ).toBeVisible();
  await page.getByLabel("Password").fill(password);
  const loginResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/auth/login" &&
      response.request().method() === "POST",
  );
  await page.getByLabel("Password").press("Enter");
  expect((await loginResponse).status()).toBe(200);
  expect(nativeSubmissions).toEqual([]);
  await expect(page).toHaveURL("/admin/posts");
  await expect(page.getByRole("link", { name: "Private draft fixture" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Notes from the riverside" })).toBeVisible();

  await page.goto("/");
  const account = page.locator('summary[aria-label="Account"]');
  await account.click();
  const accountPanel = page.getByRole("group", { name: "Account" });
  await expect(accountPanel.getByText(email, { exact: true })).toBeVisible();
  await accountPanel.getByRole("link", { name: "Manage posts" }).click();
  await expect(page).toHaveURL("/admin/posts");

  const session = await (await context.request.get("/api/auth/session")).json();
  const html = await context.request.get("/admin/posts");
  expect(html.headers()["cache-control"]).toContain("no-store");
  expect(await html.text()).not.toContain(session.csrfToken);
  expect(
    await page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)]),
  ).toEqual([]);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Manage posts" })).toBeVisible();

  let id: string | undefined;
  const origin = new URL(page.url()).origin;
  try {
    const slug = `ui-${randomUUID()}`;
    await page.getByRole("link", { name: "New post" }).click();
    await page.getByLabel("Title").fill("Administrator workflow fixture");
    await page.getByLabel("Slug").fill("Invalid Slug");
    await page.getByLabel("Summary (optional)").fill("To be cleared");
    await page.getByLabel("Markdown body").fill("# First version\n\nMarkdown content");
    await page.getByRole("button", { name: "Create draft" }).click();
    await expect(page.getByLabel("Slug")).toHaveAttribute("aria-invalid", "true");
    await page.getByLabel("Slug").fill("a-short-walk");
    await page.getByRole("button", { name: "Create draft" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "That post URL is already in use." }),
    ).toBeVisible();
    await expect(page.getByLabel("Markdown body")).toHaveValue(
      "# First version\n\nMarkdown content",
    );
    await page.getByLabel("Slug").fill(slug);
    const created = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/api/admin/posts" &&
        response.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Create draft" }).click();
    expect((await created).status()).toBe(201);
    await expect(page).toHaveURL(/\/admin\/posts\/[a-f0-9-]{36}/);
    id = new URL(page.url()).pathname.split("/").at(-1);
    await expect(page.getByText("Draft created.")).toBeVisible();
    const detail = new URL(page.url()).pathname;
    expect(detail).toMatch(/^\/admin\/posts\/[a-f0-9-]{36}$/);
    expect((await context.request.get(`/posts/${slug}`)).status()).toBe(404);
    await expect(page.getByLabel("Slug")).toHaveAttribute("readonly", "");
    await page.getByLabel("Summary (optional)").fill("");
    await page.getByLabel("Markdown body").fill("# Edited version\n\nPreserve this line");
    await expect(page.getByText("You have unsaved changes.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Publish", exact: true })).toBeDisabled();
    await page
      .getByLabel("Markdown body")
      .fill(
        "# Unsaved preview\n\n**Preview text**\n\n<script>window.draftPreviewExecuted = true</script>\n\n[Unsafe](javascript:alert%281%29)",
      );
    await page.getByRole("button", { name: "Preview draft" }).click();
    const preview = page.getByRole("region", { name: "Preview draft" });
    await expect(preview.getByRole("heading", { name: "Unsaved preview" })).toBeVisible();
    await expect(preview.locator("strong")).toHaveText("Preview text");
    await expect(preview.locator("script, a")).toHaveCount(0);
    expect((await context.request.get(`/posts/${slug}`)).status()).toBe(404);
    await page.getByRole("button", { name: "Hide preview" }).click();
    await expect(preview).toBeHidden();
    await page.getByLabel("Markdown body").fill("# Edited version\n\nPreserve this line");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Draft saved.")).toBeVisible();
    await page.getByRole("button", { name: "Publish", exact: true }).click();
    await expect(page.getByText("Post published.")).toBeVisible();
    await expect(page.getByText("Published", { exact: true })).toHaveCSS(
      "color",
      "rgb(22, 101, 52)",
    );
    await expect(page.getByRole("button", { name: "Preview draft" })).toBeHidden();
    await expect(page.getByLabel("Markdown body")).toHaveAttribute("readonly", "");
    await expect(page.getByRole("link", { name: "View public article" })).toHaveAttribute(
      "href",
      `/posts/${slug}`,
    );
    await page.getByRole("link", { name: "View public article" }).click();
    await expect(page).toHaveURL(`/posts/${slug}`);
    await expect(page).toHaveTitle("Administrator workflow fixture | Publishing Hub");
    await expect(page.getByText("Preserve this line")).toBeVisible();
    await page.goBack();
    await expect(page.getByRole("heading", { name: "Published post" })).toBeVisible();

    await page.getByRole("button", { name: "Unpublish", exact: true }).click();
    const unpublish = page.getByRole("dialog", { name: "Unpublish this post?" });
    await expect(unpublish.getByRole("button", { name: "Cancel" })).toBeFocused();
    await unpublish.getByRole("button", { name: "Unpublish" }).click();
    await expect(page.getByText("Post unpublished.")).toBeVisible();
    await expect(page.getByLabel("Markdown body")).toBeEditable();
    await expect(page.getByLabel("Summary (optional)")).toHaveValue("");
    expect((await context.request.get(`/posts/${slug}`)).status()).toBe(404);

    await page.getByRole("button", { name: "Delete draft" }).click();
    const remove = page.getByRole("dialog", { name: "Delete this draft?" });
    await remove.press("Escape");
    await expect(remove).toBeHidden();
    await expect(page.getByRole("button", { name: "Delete draft" })).toBeFocused();
    await page.getByRole("button", { name: "Delete draft" }).click();
    await remove.getByRole("button", { name: "Delete draft" }).click();
    await expect(page).toHaveURL("/admin/posts");
    await expect(page.getByRole("link", { name: "Administrator workflow fixture" })).toBeHidden();
    id = undefined;
    await account.click();
    await accountPanel.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL("/admin/login");
    await page.goBack();
    await expect(page).toHaveURL("/admin/login");
    await page.goto(detail);
    await expect(page).toHaveURL("/admin/login");
  } finally {
    if (id) await removeFixtureDraft(page.request, origin, id);
  }
});

test("preserves stale edits, handles session expiry and supports Korean and dark mode", async ({
  page,
  context,
}) => {
  await login(page);
  await page.getByRole("link", { name: "Private draft fixture" }).click();
  const detail = new URL(page.url()).pathname;
  const api = `/api${detail}`;
  const prior = await (await context.request.get(api)).json();
  const session = await (await context.request.get("/api/auth/session")).json();
  await page.getByLabel("Title").fill("Unsaved local edit");
  const headers = { origin: new URL(page.url()).origin, "x-csrf-token": session.csrfToken };
  const other = await context.request.patch(api, {
    headers: { ...headers, "x-expected-updated-at": prior.updatedAt },
    data: { body: "Concurrent edit" },
  });
  expect(other.status()).toBe(200);
  try {
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "This post changed since you opened it." }),
    ).toBeVisible();
    await expect(page.getByLabel("Title")).toHaveValue("Unsaved local edit");
    await page.getByRole("button", { name: "Reload post" }).click();
    const reload = page.getByRole("dialog", { name: "Reload this post?" });
    await reload.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByLabel("Title")).toHaveValue("Unsaved local edit");
    await page.getByRole("button", { name: "Reload post" }).click();
    await reload.getByRole("button", { name: "Reload post" }).click();
    await expect(page.getByLabel("Markdown body")).toHaveValue("Concurrent edit");
    await expect(page.getByLabel("Title")).toHaveValue(prior.title);
    await page.getByLabel("Title").fill("Unsaved local edit");
  } finally {
    const current = await (await context.request.get(api)).json();
    expect(
      (
        await context.request.patch(api, {
          headers: { ...headers, "x-expected-updated-at": current.updatedAt },
          data: { body: prior.body },
        })
      ).status(),
    ).toBe(200);
  }
  await page
    .locator("summary")
    .and(page.getByLabel("EN Language", { exact: true }))
    .click();
  await page.getByRole("button", { name: "한국어" }).click();
  await expect(page.getByRole("heading", { name: "초안 편집" })).toBeVisible();
  await page
    .locator("summary")
    .and(page.getByLabel("테마", { exact: true }))
    .click();
  await page.getByRole("button", { name: "다크" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page).toHaveURL(detail);
  await context.clearCookies();
  await page.getByRole("button", { name: "변경사항 저장" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "계속하려면 로그인해 주세요." }),
  ).toBeVisible();
  await expect(page.getByLabel("제목")).toHaveValue("Unsaved local edit");
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("link", { name: "로그인" }).click();
  await expect(page).toHaveURL("/admin/login");
  await expect(page.getByRole("heading", { name: "관리자 로그인" })).toBeVisible();
});

test("shows feedback during a protected document navigation", async ({ page }) => {
  await login(page);
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/admin/posts/new", async (route) => {
    await gate;
    await route.continue();
  });
  try {
    // Observe the outgoing document before Playwright starts waiting for the next one.
    const feedback = await page.getByRole("link", { name: "New post" }).evaluate(
      (link) =>
        new Promise<string[]>((resolve) => {
          const observer = new MutationObserver(() => {
            const statuses = document.querySelectorAll('[role="status"]');
            if (!statuses.length) return;
            observer.disconnect();
            resolve(Array.from(statuses, (node) => node.textContent ?? ""));
          });
          observer.observe(document.body, { childList: true, subtree: true });
          window.setTimeout(() => resolve([]), 3000);
          if (link instanceof HTMLAnchorElement) link.click();
        }),
    );
    expect(feedback).toEqual(["Loading…"]);
  } finally {
    release();
  }
  await expect(page).toHaveURL("/admin/posts/new");
  await expect(page.locator('[data-slot="spinner"]')).toHaveCount(0);
});
