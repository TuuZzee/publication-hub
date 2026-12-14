import { expect, test } from "@playwright/test";
import {
  access,
  createFixtureDraft,
  email,
  removeFixtureDraft,
  signInFromPage,
} from "./admin-fixture";

test("returns generic login failures and limits repeated attempts on an isolated API process", async ({
  request,
}, info) => {
  const url = new URL("/api/auth/login", String(info.config.metadata.rateLimitApiOrigin)).href;
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await request.post(url, {
      headers: { origin: "http://127.0.0.1:3100" },
      data: {
        email: attempt % 2 ? "unknown@example.test" : email,
        password: "invalid fixture password",
      },
    });
    expect(res.status()).toBe(attempt < 5 ? 401 : 429);
    const { error } = await res.json();
    expect(error.code).toBe(attempt < 5 ? "INVALID_CREDENTIALS" : "RATE_LIMITED");
    if (attempt < 5) expect(error.message).toBe("Invalid credentials");
  }
});

test("denies invalid CSRF and Origin without changing the draft or exposing session secrets", async ({
  page,
  context,
}) => {
  await signInFromPage(page);
  const origin = new URL(page.url()).origin;
  const title = "Protected mutation fixture";
  const draft = await createFixtureDraft(page, title);
  try {
    const { headers, base } = await access(context.request, origin);
    const api = `${base}/${draft.id}`;
    const revision = { "x-expected-updated-at": draft.updatedAt };
    const rejectedHeaders: Record<string, string>[] = [
      { origin },
      { origin, "x-csrf-token": "A".repeat(43) },
      { ...headers, origin: "https://foreign.example.test" },
    ];
    for (const invalid of rejectedHeaders) {
      const response = await context.request.patch(api, {
        headers: { ...revision, ...invalid },
        data: { title: "Unauthorized edit" },
      });
      expect(response.status()).toBe(403);
      expect((await response.json()).error.code).toBe("CSRF_INVALID");
    }

    await page.goto(draft.path);
    await page.getByLabel("Title").fill("Unsaved after CSRF rejection");
    await page.route("**/api/admin/posts/*", async (route) => {
      if (route.request().method() !== "PATCH") return route.continue();
      await route.continue({
        headers: { ...route.request().headers(), "x-csrf-token": "A".repeat(43) },
      });
    });
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(
      "Refresh the page and try again.",
    );
    await expect(page.getByLabel("Title")).toHaveValue("Unsaved after CSRF rejection");
    const saved = await (await context.request.get(api)).json();
    expect(saved.title).toBe(title);
    expect(saved.updatedAt).toBe(draft.updatedAt);

    const cookie = (await context.cookies()).find(({ name }) => name === "ph.local.sid");
    if (!cookie) throw new Error("Fixture session cookie missing");
    const html = await (await context.request.get(draft.path)).text();
    expect(html.includes(cookie.value) || html.includes(headers["x-csrf-token"])).toBe(false);
    expect(
      await page.evaluate(() =>
        [...Object.keys(localStorage), ...Object.keys(sessionStorage)].every(
          (key) => key === "publishing-hub.locale" || key === "publishing-hub.theme",
        ),
      ),
    ).toBe(true);
  } finally {
    await removeFixtureDraft(page.request, origin, draft.id);
  }
});

test("shows Korean empty, invalid pagination, and missing administrator post states", async ({
  page,
}, info) => {
  const web = String(info.config.metadata.fixtureDisabledOrigin);
  await access(page.request, web, String(info.config.metadata.emptyApiOrigin));
  await page.addInitScript(() => localStorage.setItem("publishing-hub.locale", "ko"));
  await page.goto(new URL("/admin/posts", web).href);
  await expect(page.getByText("아직 게시물이 없습니다.")).toBeVisible();
  await page.goto(new URL("/admin/posts?page=0", web).href);
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "페이지 번호와 페이지당 게시물 수를 확인해 주세요.",
  );
  await page.goto(new URL("/admin/posts/fdb6a88d-3efc-47d8-b4ba-a1f7cb9d347b", web).href);
  await expect(page.getByRole("heading", { name: "게시물을 찾을 수 없습니다" })).toBeVisible();
});
