import { expect, test } from "@playwright/test";

const korean = "최근 게시물";
const english = "Recent posts";

test.describe("Korean browser preference", () => {
  test.use({ locale: "ko-KR" });

  test("hydrates in Korean and persists a manual English override at the same URL", async ({
    page,
    request,
  }) => {
    const hydration: string[] = [];
    page.on("pageerror", (error) => hydration.push(error.message));
    page.on("console", (message) => {
      if (
        message.type() === "error" &&
        /hydrat|did not match|minified react error/i.test(message.text())
      ) {
        hydration.push(message.text());
      }
    });
    expect(await (await request.get("/")).text()).toContain(english);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: korean })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "ko");
    const url = page.url();
    await page
      .locator("summary")
      .and(page.getByLabel("언어 (KO)", { exact: true }))
      .click();
    await page.getByRole("button", { name: "English" }).click();
    await expect(page.getByRole("heading", { name: english })).toBeVisible();
    expect(page.url()).toBe(url);
    await page.goto("/session-fixture");
    await page.getByRole("link", { name: "Home" }).click();
    await expect(page).toHaveURL(url);
    await page.reload();
    await expect(page.getByRole("heading", { name: english })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    expect(hydration).toEqual([]);
  });
});

test("falls back to English when browser languages are unsupported", async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "languages", { get: () => ["fr-FR", "ja"] }),
  );
  await page.goto("/");
  await expect(page.getByRole("heading", { name: english })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

test("uses navigator.language when the language list and storage are unavailable", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "languages", { get: () => [] });
    Object.defineProperty(navigator, "language", { get: () => "ko-KR" });
    Object.defineProperty(window, "localStorage", {
      get: () => {
        throw new Error("blocked");
      },
    });
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: korean })).toBeVisible();
  await page
    .locator("summary")
    .and(page.getByLabel("언어 (KO)", { exact: true }))
    .click();
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByRole("heading", { name: english })).toBeVisible();
});
