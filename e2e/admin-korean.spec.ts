import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { email, navbarControl, password, removeFixtureDraft } from "./admin-fixture";

test.use({ locale: "ko-KR" });

test("completes the publication lifecycle through the Korean interface", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) =>
    errors.push(error.message.match(/Minified React error #\d+/)?.[0] ?? error.name),
  );
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      /hydrat|did not match|Minified React error/i.test(message.text())
    ) {
      errors.push("Hydration console error");
    }
  });
  await page.goto("/?limit=1");
  const origin = new URL(page.url()).origin;
  await expect(page.getByRole("heading", { name: "최근 게시물" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "게시물 페이지" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "ko");

  await page.goto("/admin/login");
  await expect(page.getByRole("heading", { name: "관리자 로그인" })).toBeVisible();
  const emailField = page.getByRole("textbox", { name: "이메일" });
  const passwordField = page.getByLabel("비밀번호");
  await emailField.focus();
  await page.keyboard.type(email);
  await page.keyboard.press("Tab");
  await expect(passwordField).toBeFocused();
  await page.keyboard.type(password);
  let release = () => {};
  const loginGate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let attempts = 0;
  await page.route("**/api/auth/login", async (route) => {
    attempts++;
    await loginGate;
    await route.continue();
  });
  try {
    await page.keyboard.press("Enter");
    const pending = page.getByRole("button", { name: "처리 중…" });
    await expect(pending).toBeDisabled();
    await expect(pending.locator('[data-slot="spinner"]')).toHaveAttribute("aria-hidden", "true");
    await page.keyboard.press("Enter");
  } finally {
    release();
  }
  await expect(page.getByRole("heading", { name: "게시물 관리" })).toBeVisible();
  expect(attempts).toBe(1);
  await expect(page.getByText("초안", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("게시됨", { exact: true }).first()).toBeVisible();

  const title = "PR-10 Korean browser article";
  const slug = `ko-${randomUUID()}`;
  let draftId: string | undefined;
  try {
    await page.getByRole("link", { name: "새 게시물" }).click();
    await page.getByLabel("제목").fill(title);
    await page.getByLabel("슬러그").fill("Invalid Korean workflow slug");
    await page.getByLabel("요약 (선택 사항)").fill("Summary from the author");
    const body = page.getByLabel("마크다운 본문");
    await body.fill("First version");
    await page.getByRole("button", { name: "초안 만들기" }).click();
    await expect(page.getByLabel("슬러그")).toHaveAccessibleDescription(/형식을 확인해 주세요/);
    await expect(page.getByLabel("슬러그")).toBeFocused();
    await page.getByLabel("슬러그").fill(slug);
    const creation = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/api/admin/posts" &&
        response.request().method() === "POST",
    );
    await page.getByRole("button", { name: "초안 만들기" }).click();
    expect((await creation).status()).toBe(201);
    await expect(page).toHaveURL(/\/admin\/posts\/[a-f0-9-]{36}/);
    draftId = new URL(page.url()).pathname.split("/").at(-1);
    await expect(page.getByText("초안을 만들었습니다.")).toBeVisible();
    expect((await page.request.get(`/posts/${slug}`)).status()).toBe(404);

    await body.fill("## A Korean workflow sample\n\n**Rendered article text**");
    await page.getByRole("button", { name: "초안 미리보기" }).press("Enter");
    const preview = page.getByRole("region", { name: "초안 미리보기" });
    await expect(preview.getByRole("heading", { name: "A Korean workflow sample" })).toBeVisible();
    await expect(preview.locator("strong")).toHaveText("Rendered article text");
    await page.getByRole("button", { name: "변경사항 저장" }).press("Enter");
    await expect(page.getByText("초안을 저장했습니다.")).toBeVisible();
    await page.getByRole("button", { name: "게시", exact: true }).click();
    await expect(page.getByText("게시물을 공개했습니다.")).toBeVisible();
    await expect(body).toHaveAttribute("readonly", "");
    await page.getByRole("link", { name: "공개 게시물 보기" }).click();
    await expect(page).toHaveURL(`/posts/${slug}`);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      "content",
      "Summary from the author",
    );
    await expect(page.locator("article strong")).toHaveText("Rendered article text");
    await expect(page.locator("html")).toHaveAttribute("lang", "ko");

    await page.goBack();
    await expect(page.getByRole("heading", { name: "게시된 글" })).toBeVisible();
    await page.getByRole("button", { name: "게시 취소" }).click();
    const unpublish = page.getByRole("dialog", { name: "이 게시물의 공개를 취소할까요?" });
    await unpublish.getByRole("button", { name: "게시 취소" }).click();
    await expect(page.getByText("게시를 취소했습니다.")).toBeVisible();
    expect((await page.request.get(`/posts/${slug}`)).status()).toBe(404);

    await page.getByRole("button", { name: "초안 삭제" }).press("Enter");
    const remove = page.getByRole("dialog", { name: "이 초안을 삭제할까요?" });
    await expect(remove).toHaveAccessibleDescription(/영구적으로 삭제/);
    await expect(remove.getByRole("button", { name: "취소" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(remove.getByRole("button", { name: "초안 삭제" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL("/admin/posts");
    await expect(page.getByRole("link", { name: title })).toBeHidden();
    draftId = undefined;

    await navbarControl(page, "계정").press("Enter");
    await page.getByRole("button", { name: "로그아웃" }).press("Enter");
    await expect(page).toHaveURL("/admin/login");
    await page.goto("/admin/posts/new");
    await expect(page).toHaveURL("/admin/login");
    expect(errors).toEqual([]);
  } finally {
    if (draftId) await removeFixtureDraft(page.request, origin, draftId);
  }
});
