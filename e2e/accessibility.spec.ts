import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  createFixtureDraft,
  navbarControl,
  removeFixtureDraft,
  signInFromPage,
} from "./admin-fixture";

async function audit(page: Page, state: string) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) })),
    state,
  ).toEqual([]);
}

test("audits the public list, dark article and sign-in", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Recent posts" })).toBeVisible();
  await audit(page, "English light public list");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/posts/notes-from-the-riverside");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await audit(page, "English dark public article");
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/admin/login");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
  await audit(page, "English light sign-in");
});

test("audits the admin list, forms, validation, preview, published detail and modal", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.emulateMedia({ colorScheme: "light" });
  await signInFromPage(page);
  await page.getByRole("link", { name: "New post" }).click();
  await expect(page.getByLabel("Title")).toBeEditable();
  await audit(page, "English new draft form");
  await page.getByLabel("Title").fill("Accessibility validation");
  await page.getByLabel("Slug").fill("Not a slug");
  await page.getByLabel("Markdown body").fill("Example body");
  await page.getByRole("button", { name: "Create draft" }).press("Enter");
  await expect(page.getByLabel("Slug")).toHaveAccessibleDescription(/Check the format/);
  await expect(page.getByLabel("Slug")).toBeFocused();
  await audit(page, "English inline validation");
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("link", { name: "All posts" }).click();
  await navbarControl(page, "EN Language").click();
  await page.getByRole("button", { name: "한국어" }).click();
  await expect(page.getByRole("heading", { name: "게시물 관리" })).toBeVisible();
  await audit(page, "Korean administrator list");

  const draft = await createFixtureDraft(page, "Audit draft");
  const origin = new URL(page.url()).origin;
  try {
    await page.goto(draft.path);
    await expect(page.getByLabel("제목")).toBeEditable();
    await audit(page, "Korean draft editor");
    await page.getByRole("button", { name: "초안 미리보기" }).click();
    await expect(page.getByRole("region", { name: "초안 미리보기" })).toBeVisible();
    await audit(page, "Open Markdown preview");
    await navbarControl(page, "테마").click();
    await page.getByRole("button", { name: "다크" }).click();
    await page.getByRole("button", { name: "게시", exact: true }).click();
    await expect(page.getByText("게시됨", { exact: true })).toBeVisible();
    await audit(page, "Dark read-only published editor");
    const action = page.getByRole("button", { name: "게시 취소" });
    await action.press("Enter");
    const dialog = page.getByRole("dialog", { name: "이 게시물의 공개를 취소할까요?" });
    await expect(dialog).toHaveAccessibleDescription(/새로 접속하는 독자/);
    await expect(dialog.getByRole("button", { name: "취소", exact: true })).toBeFocused();
    await audit(page, "Open confirmation");
    await page.keyboard.press("Escape");
    await expect(action).toBeFocused();
  } finally {
    await removeFixtureDraft(page.request, origin, draft.id);
  }
});

test("uses the keyboard to skip navigation, page through summaries, and open an article", async ({
  page,
}) => {
  await page.goto("/?limit=1");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await page.keyboard.press("Tab");
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Publishing Hub" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Notes from the riverside" })).toBeFocused();
  await page.keyboard.press("Tab");
  const next = page.getByRole("link", { name: "Next" });
  await expect(next).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/?page=2&limit=1");
  const article = page.getByRole("link", { name: "A short walk before sunrise" });
  await article.press("Enter");
  await expect(page.getByRole("heading", { name: "A short walk before sunrise" })).toBeVisible();
});
