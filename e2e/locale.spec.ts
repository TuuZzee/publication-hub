import { expect, test } from "@playwright/test";

const korean = "퍼블리싱 허브에 오신 것을 환영합니다";
const english = "Welcome to Publishing Hub";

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
    await expect(page.getByText(korean)).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "ko");
    const url = page.url();
    await page.getByRole("combobox").selectOption("en");
    await expect(page.getByText(english)).toBeVisible();
    expect(page.url()).toBe(url);
    await page.goto("/session-fixture");
    await page.getByRole("link", { name: "Home" }).click();
    await expect(page).toHaveURL(url);
    await page.reload();
    await expect(page.getByText(english)).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    expect(hydration).toEqual([]);
  });
});

test("falls back to English when browser languages are unsupported", async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "languages", { get: () => ["fr-FR", "ja"] }),
  );
  await page.goto("/");
  await expect(page.getByText(english)).toBeVisible();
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
  await expect(page.getByText(korean)).toBeVisible();
  await page.getByRole("combobox").selectOption("en");
  await expect(page.getByText(english)).toBeVisible();
});
