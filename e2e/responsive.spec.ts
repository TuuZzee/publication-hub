import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  createFixtureDraft,
  navbarControl,
  removeFixtureDraft,
  signInFromPage,
} from "./admin-fixture";

async function fits(page: Page, locator: Locator, width: number) {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    width,
  );
}

for (const width of [320, 375, 768, 1280]) {
  test(`reader controls and pagination fit at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 880 });
    await page.goto("/?limit=1");
    await fits(page, navbarControl(page, "EN Language"), width);
    await fits(page, navbarControl(page, "Theme"), width);
    const next = page.getByRole("link", { name: "Next" });
    await fits(page, next, width);
    await next.click();
    await expect(page).toHaveURL("/?page=2&limit=1");
    await expect(page.getByRole("link", { name: "A short walk before sunrise" })).toBeVisible();
  });
}

test("fits the admin controls, preview, dialog and a long public article on mobile", async ({
  page,
}) => {
  const width = 320;
  await page.setViewportSize({ width, height: 860 });
  await page.goto("/admin/login");
  await fits(page, page.getByLabel("Email"), width);
  await fits(page, page.getByRole("button", { name: "Sign in" }), width);
  await signInFromPage(page);
  const origin = new URL(page.url()).origin;
  await fits(page, page.getByRole("link", { name: "New post" }), width);
  const account = navbarControl(page, "Account");
  await account.click();
  const menu = page.getByRole("group", { name: "Account" });
  await fits(page, menu.getByRole("link", { name: "Manage posts" }), width);
  await fits(page, menu.getByRole("button", { name: "Sign out" }), width);
  await page.keyboard.press("Escape");
  await navbarControl(page, "Theme").click();
  await page.getByRole("button", { name: "Dark" }).click();

  const title = "A long title ".repeat(11).trim();
  const draft = await createFixtureDraft(
    page,
    title,
    "## Long Markdown\n\n```text\n" + "abcdef".repeat(55) + "\n```",
  );
  try {
    await page.goto(draft.path);
    await fits(page, page.getByLabel("Markdown body"), width);
    const previewButton = page.getByRole("button", { name: "Preview draft" });
    await previewButton.press("Enter");
    await expect(page.getByRole("button", { name: "Hide preview" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    const preview = page.getByRole("region", { name: "Preview draft" });
    await fits(page, preview, width);
    const code = preview.locator("pre");
    expect(await code.evaluate((node) => node.scrollWidth > node.clientWidth)).toBe(true);

    await page.getByRole("button", { name: "Delete draft" }).press("Enter");
    const dialog = page.getByRole("dialog", { name: "Delete this draft?" });
    await fits(page, dialog, width);
    const cancel = dialog.getByRole("button", { name: "Cancel" });
    await expect(cancel).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(dialog.getByRole("button", { name: "Delete draft" })).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(cancel).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("button", { name: "Delete draft" })).toBeFocused();

    await page.getByRole("button", { name: "Publish", exact: true }).click();
    await expect(page.getByText("Published", { exact: true })).toHaveCSS(
      "color",
      "rgb(134, 239, 172)",
    );
    await page.getByRole("link", { name: "View public article" }).click();
    await fits(page, page.getByRole("heading", { name: title }), width);
    expect(
      await page.locator("article pre").evaluate((node) => node.scrollWidth > node.clientWidth),
    ).toBe(true);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  } finally {
    await removeFixtureDraft(page.request, origin, draft.id);
  }
});
