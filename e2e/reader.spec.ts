import { expect, test } from "@playwright/test";

const title = "Notes from the riverside";
const detail = "/posts/notes-from-the-riverside";

test("lists only published summaries and renders article Markdown with safe links", async ({
  page,
}) => {
  const response = await page.goto("/");
  expect(response?.headers()["cache-control"]).toContain("no-store");
  const featured = page.getByRole("link", { name: title });
  await expect(featured).toBeVisible();
  await expect(page.getByText("A short field note", { exact: false })).toBeVisible();
  await expect(page.getByText("A quieter route")).toHaveCount(0);
  await expect(page.getByText("Private draft fixture")).toHaveCount(0);
  await featured.click();
  await expect(page).toHaveURL(detail);
  await expect(page).toHaveTitle(`${title} | Publishing Hub`);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    "content",
    /A short field note/,
  );
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByRole("heading", { name: "A quieter route" })).toBeVisible();
  await expect(page.locator("article strong")).toHaveText("quiet");
  await expect(page.locator("article blockquote")).toContainText("The water was still.");
  await expect(page.locator("article pre code")).toContainText("<script>code example</script>");
  await expect(page.getByRole("link", { name: "external reference" })).toHaveAttribute(
    "rel",
    "noopener noreferrer",
  );
  await expect(page.getByRole("link", { name: "the earlier walk" })).toHaveAttribute(
    "href",
    "/posts/a-short-walk",
  );
  await expect(page.locator("article script, article img, article [onerror]")).toHaveCount(0);
  await expect(page.locator("article a")).toHaveCount(2);
  expect(
    await page.evaluate(
      () => Reflect.has(window, "readerScript") || Reflect.has(window, "readerHandler"),
    ),
  ).toBe(false);
});

test("uses the same 404 for malformed, missing, and draft slugs", async ({ page }) => {
  for (const slug of ["No!", "missing-reader-post", "private-reader-draft"]) {
    expect((await page.goto(`/posts/${slug}`))?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    await expect(page.getByRole("link", { name: "All posts" })).toHaveAttribute("href", "/");
  }
});

test("paginates without dropping the limit and rejects invalid query input", async ({ page }) => {
  await page.goto("/?limit=1");
  await expect(page.getByRole("link", { name: title })).toBeVisible();
  await expect(page.getByText("Page 1 of 2")).toBeVisible();
  await page.getByRole("link", { name: "Next" }).click();
  await expect(page).toHaveURL("/?page=2&limit=1");
  await expect(page.getByRole("link", { name: "A short walk before sunrise" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Next" })).toHaveCount(0);
  await page.getByRole("link", { name: "Previous" }).click();
  await expect(page).toHaveURL("/?limit=1");
  await page.goto("/?page=3&limit=1");
  await expect(page.getByRole("heading", { name: "That page is out of range" })).toBeVisible();
  await expect(page.getByRole("link", { name: "All posts" })).toHaveAttribute("href", "/?limit=1");

  for (const query of ["page=0", "limit=51", "page=1&page=2", "sort=title"]) {
    await page.goto(`/?${query}`);
    await expect(page.getByRole("heading", { name: "Invalid page address" })).toBeVisible();
  }
});

test("shows empty results and stops serving an article immediately after unpublishing", async ({
  page,
  request,
}, info) => {
  const { emptyApiOrigin, fixtureDisabledOrigin } = info.config.metadata;
  const webOrigin = String(fixtureDisabledOrigin);
  const api = String(emptyApiOrigin);
  const title = "A short-lived article";
  const slug = "short-lived-article";
  const article = new URL(`/posts/${slug}`, webOrigin).href;
  const origin = { origin: webOrigin };
  await page.goto(webOrigin);
  await expect(page.getByRole("heading", { name: "No posts yet" })).toBeVisible();

  const login = await request.post(`${api}/api/auth/login`, {
    headers: origin,
    data: { email: process.env.PH_E2E_ADMIN_EMAIL, password: process.env.PH_E2E_ADMIN_PASSWORD },
  });
  expect(login.status()).toBe(200);
  const { csrfToken } = (await login.json()) as { csrfToken: string };
  const writeHeaders = { ...origin, "x-csrf-token": csrfToken };
  const created = await request.post(`${api}/api/admin/posts`, {
    headers: writeHeaders,
    data: { title, slug, body: "# Article body" },
  });
  expect(created.status()).toBe(201);
  const draft = (await created.json()) as { id: string; updatedAt: string };
  const post = `${api}/api/admin/posts/${draft.id}`;
  expect((await page.goto(article))?.status()).toBe(404);

  const publish = await request.post(`${post}/publish`, {
    headers: { ...writeHeaders, "x-expected-updated-at": draft.updatedAt },
  });
  expect(publish.status()).toBe(200);
  const published = (await publish.json()) as { updatedAt: string };
  const freshArticle = await page.reload();
  expect(freshArticle?.status()).toBe(200);
  expect(freshArticle?.headers()["cache-control"]).toContain("no-store");
  await expect(page.getByRole("heading", { name: title })).toBeVisible();

  const unpublish = await request.post(`${post}/unpublish`, {
    headers: { ...writeHeaders, "x-expected-updated-at": published.updatedAt },
  });
  expect(unpublish.status()).toBe(200);
  expect((await page.reload())?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await page.goto(webOrigin);
  await expect(page.getByRole("heading", { name: "No posts yet" })).toBeVisible();
});

test("shows a retryable error when the upstream is unavailable", async ({ page }, info) => {
  const { unavailableOrigin } = info.config.metadata;
  await page.goto(String(unavailableOrigin));
  await expect(page.getByRole("heading", { name: "The reader couldn’t load" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "No posts yet" })).toHaveCount(0);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("button", { name: "Try again" })).toBeEnabled();
  await page.goto(new URL(detail, String(unavailableOrigin)).href);
  await expect(page.getByRole("heading", { name: "The reader couldn’t load" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Page not found" })).toHaveCount(0);
});

test("announces pending navigation without shifting the current page", async ({ page }) => {
  await page.goto("/");
  let allowNavigation: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    allowNavigation = resolve;
  });
  await page.route(
    (url) => url.pathname === detail,
    async (route) => {
      await gate;
      await route.continue();
    },
  );
  try {
    await page.getByRole("link", { name: title }).click();
    const status = page.getByRole("status");
    await expect(status).toHaveText("Loading…");
    const spinner = status.locator('[data-slot="spinner"]');
    await expect(spinner).toHaveAttribute("aria-hidden", "true");
    await expect(spinner).toHaveCSS("animation-name", "spin");
    await expect(status).toContainText("reading glasses");
    await expect(page.getByRole("heading", { name: "Recent posts" })).toBeVisible();
  } finally {
    allowNavigation();
  }
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0);
});

test("keeps language, URL and article text stable and adapts the date", async ({ page }) => {
  await page.goto(detail);
  const date = page.locator("article time");
  const timestamp = await date.getAttribute("datetime");
  await expect(date).toContainText("Published");
  await page
    .locator("summary")
    .and(page.getByLabel("EN Language", { exact: true }))
    .click();
  await page.getByRole("button", { name: "한국어" }).click();
  await expect(page).toHaveURL(detail);
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByRole("link", { name: "모든 게시물" })).toBeVisible();
  await expect(date).toContainText("에 게시");
  expect(await date.getAttribute("datetime")).toBe(timestamp);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "ko");
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
});

test("tracks system appearance and persists explicit themes on mobile without hydration errors", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      /hydrat|minified react error|did not match/i.test(message.text())
    ) {
      errors.push(message.text());
    }
  });
  await page.setViewportSize({ width: 320, height: 800 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  const root = page.locator("html");
  const theme = page.locator("summary").and(page.getByLabel("Theme", { exact: true }));
  await expect(theme).toHaveAccessibleDescription("System");
  await expect(root).toHaveAttribute("data-theme", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(root).toHaveAttribute("data-theme", "light");
  await theme.click();
  await page.getByRole("button", { name: "Dark" }).click();
  await expect(root).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(23, 25, 28)");
  await page.getByRole("link", { name: title }).click();
  await expect(page).toHaveURL(detail);
  await page.reload();
  await expect(theme).toHaveAccessibleDescription("Dark");
  await expect(root).toHaveAttribute("data-theme", "dark");
  await page.emulateMedia({ colorScheme: "dark" });
  await theme.click();
  await page.getByRole("button", { name: "Light" }).click();
  await expect(root).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(theme).toHaveAccessibleDescription("Light");
  await expect(root).toHaveAttribute("data-theme", "light");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(250, 249, 246)");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  expect(errors).toEqual([]);
});

test("navbar dropdowns share one open panel and return focus after keyboard selection or dismissal", async ({
  page,
}) => {
  await page.goto("/");
  const language = page.locator("summary").and(page.getByLabel("EN Language", { exact: true }));
  const theme = page.locator("summary").and(page.getByLabel("Theme", { exact: true }));
  const languages = page.getByRole("group", { name: "Language" });
  const themes = page.getByRole("group", { name: "Theme" });

  await language.press("Enter");
  await expect(languages.getByRole("button", { name: "English", pressed: true })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(languages.getByRole("button", { name: "English" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(languages).toBeHidden();
  await expect(language).toBeFocused();

  await language.click();
  await theme.click();
  await expect(languages).toBeHidden();
  await expect(themes.getByRole("button", { name: "System", pressed: true })).toBeVisible();
  await themes.getByRole("button", { name: "Dark" }).press("Enter");
  await expect(themes).toBeHidden();
  await expect(theme).toBeFocused();
  await expect(theme).toHaveAccessibleDescription("Dark");

  await theme.click();
  await expect(themes.getByRole("button", { name: "Dark", pressed: true })).toBeVisible();
  await page.getByRole("heading", { name: "Recent posts" }).click();
  await expect(themes).toBeHidden();
});

test("falls back to system appearance when a stored theme is unrecognized", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("publishing-hub.theme", "invalid"));
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await expect(
    page.locator("summary").and(page.getByLabel("Theme", { exact: true })),
  ).toHaveAccessibleDescription("System");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(23, 25, 28)");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(250, 249, 246)");
});

test.describe("reader without JavaScript", () => {
  test.use({ javaScriptEnabled: false, colorScheme: "dark" });
  test("renders with the system palette and keeps article navigation usable", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(23, 25, 28)");
    await page.getByRole("link", { name: title }).click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
  });
});

test("keeps slow Korean pagination feedback still and within the viewport", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => localStorage.setItem("publishing-hub.locale", "ko"));
  await page.goto("/?limit=1");
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    (url) => url.pathname === "/" && url.searchParams.get("page") === "2",
    async (route) => {
      await gate;
      await route.continue();
    },
  );
  try {
    await page.getByRole("link", { name: "다음" }).click();
    const status = page.getByRole("status");
    await expect(status).toHaveText("불러오는 중…");
    await expect(status.locator("svg")).toHaveCSS("animation-name", "none");
    await expect(status).toContainText("돋보기");
    await expect(status).toBeInViewport({ ratio: 1 });
  } finally {
    release();
  }
  await expect(page).toHaveURL(/page=2/);
  await expect(page.getByRole("status")).toHaveCount(0);
});
