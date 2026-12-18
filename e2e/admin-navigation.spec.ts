import { expect, test, type Dialog, type Page } from "@playwright/test";
import {
  access,
  createFixtureDraft,
  email,
  navbarControl,
  removeFixtureDraft,
  signInFromPage,
} from "./admin-fixture";

test.use({ launchOptions: { ignoreDefaultArgs: ["--disable-back-forward-cache"] } });

async function cancelNavigation(page: Page, action: () => Promise<unknown>) {
  const seen = page.waitForEvent("dialog", { timeout: 5_000 });
  const dismiss = async (dialog: Dialog) => {
    await dialog.dismiss();
  };
  page.once("dialog", dismiss);
  const [dialog] = await Promise.all([seen, action()]);
  expect(dialog.type()).toBe("beforeunload");
}

test("warns before leaving an edited draft, then allows normal navigation after save", async ({
  page,
}) => {
  await signInFromPage(page);
  const origin = new URL(page.url()).origin;
  const draft = await createFixtureDraft(page, "Navigation draft");
  try {
    await page.goto(draft.path);
    const body = page.getByLabel("Markdown body");
    await body.fill("An unsaved change");
    await cancelNavigation(page, () =>
      page.getByRole("link", { name: "All posts" }).click({ noWaitAfter: true }),
    );
    await expect(page.locator('[data-slot="spinner"]')).toHaveCount(0);
    await cancelNavigation(page, () =>
      page.evaluate(() => {
        requestAnimationFrame(() => location.reload());
      }),
    );
    await cancelNavigation(page, () =>
      page.evaluate(() => {
        requestAnimationFrame(() => history.back());
      }),
    );
    await expect(page).toHaveURL(draft.path);
    await expect(body).toHaveValue("An unsaved change");
    await page.getByRole("button", { name: "Save changes" }).press("Enter");
    await expect(page.getByText("Draft saved.")).toBeVisible();
    await page.getByRole("link", { name: "All posts" }).click();
    await expect(page).toHaveURL("/admin/posts");
    await page.goBack();
    await expect(body).toHaveValue("An unsaved change");
    await body.click();
    await body.fill("Unsaved before Forward");
    await cancelNavigation(page, () =>
      page.evaluate(() => {
        requestAnimationFrame(() => history.forward());
      }),
    );
    await expect(body).toHaveValue("Unsaved before Forward");
    await page.getByRole("button", { name: "Cancel", exact: true }).press("Enter");
    await expect(body).toHaveValue("An unsaved change");
    await page.goForward();
    await expect(page).toHaveURL("/admin/posts");
  } finally {
    await removeFixtureDraft(page.request, origin, draft.id);
  }
});

test("account menu removes stale identity when session status fails and offers a retry", async ({
  page,
}) => {
  await signInFromPage(page);
  const trigger = navbarControl(page, "Account");
  await trigger.click();
  const menu = page.getByRole("group", { name: "Account" });
  await expect(menu.getByText(email, { exact: true })).toBeVisible();
  await page.route("**/api/auth/session", (route) => route.fulfill({ status: 503 }));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(menu.getByText("Session status is temporarily unavailable.")).toBeVisible();
  await expect(menu.getByText(email, { exact: true })).toBeHidden();
  await expect(menu.getByRole("link", { name: "Manage posts" })).toBeVisible();
  await page.unroute("**/api/auth/session");
  await menu.getByRole("button", { name: "Try again" }).click();
  await expect(menu.getByText(email, { exact: true })).toBeVisible();
  await expect(menu.getByRole("button", { name: "Sign out" })).toBeVisible();
});

test("revoked cookies cannot restore protected content through browser history", async ({
  page,
  context,
}) => {
  await signInFromPage(page);
  const origin = new URL(page.url()).origin;
  await page.getByRole("link", { name: "Private draft fixture" }).click();
  await expect(page.getByLabel("Title")).toHaveValue("Private draft fixture");
  const cookie = (await context.cookies()).find(({ name }) => name === "ph.local.sid");
  if (!cookie) throw new Error("Fixture session cookie missing");
  await page.goto("/");
  const { headers } = await access(context.request, origin);
  expect((await context.request.post("/api/auth/logout", { headers })).status()).toBe(204);
  await context.addCookies([cookie]);
  expect((await context.request.get("/api/admin/posts")).status()).toBe(401);

  await page.goBack();
  await expect(page).toHaveURL("/admin/login");
  await expect(page.getByLabel("Title")).toHaveCount(0);
  await expect(page.getByText("Private draft fixture")).toHaveCount(0);
  await page.goForward();
  await expect(page.getByText("Private draft fixture")).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL("/admin/login");
  await expect(page.getByText("Private draft fixture")).toHaveCount(0);
});
