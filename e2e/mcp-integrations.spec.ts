import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { navbarControl, signInFromPage } from "./admin-fixture";

const path = "/admin/integrations/mcp";
const credentials = "/api/admin/integrations/credentials";

test.use({ trace: "off", screenshot: "off", video: "off" });

async function audit(page: Page) {
  const report = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  // Avoid including markup that could contain the browser-issued key in a failed test report.
  expect(report.violations.map(({ id }) => id)).toEqual([]);
}

test("protects MCP credentials and reveals a new key only in the issuance dialog", async ({
  baseURL,
  context,
  page,
}) => {
  if (!baseURL) throw new Error("Missing test web origin.");
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseURL });
  await page.goto(path);
  await expect(page).toHaveURL("/admin/login");
  await signInFromPage(page);
  await navbarControl(page, "Account").click();
  await page.getByRole("link", { name: "Integrations" }).click();
  await expect(page.getByRole("heading", { name: "MCP integrations" })).toBeVisible();
  await audit(page);

  const create = page.getByRole("button", { name: "Create credential", exact: true });
  await create.focus();
  await page.keyboard.press("Enter");
  const form = page.getByRole("dialog", { name: "Create credential" });
  await expect(form.getByRole("textbox", { name: "Credential name" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(form).toHaveCount(0);
  await expect(create).toBeFocused();
  await create.click();
  const name = `Desktop ${randomUUID().slice(0, 8)}`;
  await form.getByRole("textbox", { name: "Credential name" }).fill("   ");
  await form.getByRole("button", { name: "Create credential" }).click();
  await expect(form.getByRole("textbox", { name: "Credential name" })).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(form.getByRole("alert")).toHaveText("Enter a name from 1 to 80 characters.");
  await form.getByRole("textbox", { name: "Credential name" }).fill(name);
  await form.getByRole("spinbutton", { name: "Expires in days" }).fill("1");
  await audit(page);

  const issuing = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" && new URL(response.url()).pathname === credentials,
  );
  await form.getByRole("button", { name: "Create credential" }).click();
  const response = await issuing;
  expect(response.status()).toBe(201);
  expect(response.headers()["cache-control"]).toBe("no-store");
  const reveal = page.getByRole("dialog", { name: "Save your credential" });
  await expect(reveal).toBeVisible();
  const secret = await reveal.locator("code").textContent();
  if (!secret || !secret.startsWith("phd_"))
    throw new Error("The reveal did not contain a scoped credential.");
  const copiedBefore = await page.evaluate(() => navigator.clipboard.readText());
  expect(copiedBefore === secret).toBe(false);
  await page.keyboard.press("Escape");
  await expect(reveal).toBeVisible();
  await reveal.getByRole("button", { name: "Copy credential" }).click();
  await expect(reveal.getByRole("status")).toHaveText("Copied.");
  expect((await page.evaluate(() => navigator.clipboard.readText())) === secret).toBe(true);
  await page.evaluate(() => navigator.clipboard.writeText(""));
  await audit(page);
  await reveal.getByRole("button", { name: "I’ve saved the credential" }).click();
  await expect(reveal).toHaveCount(0);
  await expect(create).toBeFocused();
  expect((await page.content()).includes(secret)).toBe(false);
  expect(page.url().includes(secret)).toBe(false);
  const stored = await page.evaluate(() =>
    JSON.stringify({
      localStorage,
      sessionStorage,
      history: history.state,
      cookies: document.cookie,
    }),
  );
  expect(stored.includes(secret)).toBe(false);

  const metadata = await page.request.get(credentials);
  expect(metadata.ok()).toBe(true);
  const body = await metadata.text();
  expect(body.includes(secret) || /"token"|"keyHash"|"csrfToken"/.test(body)).toBe(false);
  const reload = await page.reload();
  expect((await reload?.text())?.includes(secret)).toBe(false);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const row = page.getByRole("row").filter({ hasText: name });
  await expect(row).toContainText("Active");
  const revoke = row.getByRole("button", { name: `Revoke ${name}` });
  await revoke.click();
  const confirmation = page.getByRole("dialog", { name: "Revoke credential?" });
  await expect(confirmation.getByRole("button", { name: "Cancel" })).toBeFocused();
  await confirmation.getByRole("button", { name: "Cancel" }).click();
  await expect(revoke).toBeFocused();
  await expect(row).toContainText("Active");
  await revoke.click();
  await confirmation.getByRole("button", { name: "Revoke", exact: true }).click();
  await expect(row).toContainText("Revoked");
  await expect(create).toBeFocused();
  await navbarControl(page, "Account").click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/admin/login");
  await page.goBack();
  await expect(page).toHaveURL("/admin/login");
  await expect(page.getByRole("heading", { name: "MCP integrations" })).toHaveCount(0);
});

test.describe("Korean mobile credential setup", () => {
  test.use({ locale: "ko-KR", viewport: { width: 320, height: 720 }, colorScheme: "dark" });

  test("localizes credential controls and provides copyable, secret-free setup examples", async ({
    baseURL,
    context,
    page,
  }) => {
    if (!baseURL) throw new Error("Missing test web origin.");
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseURL });
    const hydrationErrors: string[] = [];
    page.on("console", (message) => {
      if (
        message.type() === "error" &&
        /hydrat|did not match|Minified React error/i.test(message.text())
      )
        hydrationErrors.push("hydration");
    });
    await signInFromPage(page, true);
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "MCP 연동" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "ko");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    expect(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth)).toBe(
      true,
    );
    await audit(page);
    await page.getByRole("button", { name: "인증 키 만들기" }).click();
    const dialog = page.getByRole("dialog", { name: "인증 키 만들기" });
    await expect(dialog.getByRole("textbox", { name: "인증 키 이름" })).toBeFocused();
    await audit(page);
    await dialog.getByRole("button", { name: "취소" }).click();
    const name = `테스트 ${randomUUID().slice(0, 8)}`;
    await page.getByRole("button", { name: "인증 키 만들기" }).click();
    await dialog.getByRole("textbox", { name: "인증 키 이름" }).fill(name);
    await dialog.getByRole("button", { name: "인증 키 만들기" }).click();
    const reveal = page.getByRole("dialog", { name: "인증 키 저장" });
    await expect(reveal).toBeVisible();
    await reveal.getByRole("button", { name: "인증 키를 저장했습니다" }).click();
    const row = page.getByRole("row").filter({ hasText: name });
    await expect(row).toContainText("유효");
    await row.getByRole("button", { name: `${name} 폐기` }).click();
    await page
      .getByRole("dialog", { name: "인증 키를 폐기할까요?" })
      .getByRole("button", { name: "폐기", exact: true })
      .click();
    await expect(row).toContainText("폐기됨");
    const selector = page.getByLabel("MCP 클라이언트", { exact: true });
    const snippet = page.locator("pre > code");
    for (const [client, marker] of [
      ["codex", "[mcp_servers.publishing-hub]"],
      ["claude", '"mcpServers"'],
      ["vscode", '"type": "stdio"'],
    ]) {
      await selector.selectOption(client);
      await expect(snippet).toContainText(marker);
      await expect(snippet).toContainText("apps/mcp/dist/main.js");
      await expect(snippet).toContainText("PH_MCP_API_BASE_URL");
      await expect(snippet).not.toContainText("phd_");
    }
    await page.getByRole("button", { name: "설정 복사" }).click();
    await expect(page.getByRole("status").filter({ hasText: "복사했습니다." })).toBeVisible();
    const copied = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
    expect(copied.mcpServers["publishing-hub"].args).toContain(
      "/absolute/path/publication-hub/apps/mcp/dist/main.js",
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth)).toBe(
      true,
    );
    expect(hydrationErrors).toEqual([]);
  });
});
