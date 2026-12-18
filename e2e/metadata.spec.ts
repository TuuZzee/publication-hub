import { expect, test } from "@playwright/test";

// Inspect the server-rendered head without hydration or browser locale changes.
test.use({ javaScriptEnabled: false, userAgent: "Twitterbot/1.0" });

const site = "Publishing Hub";
const description =
  "A Markdown publishing platform with a public reader, protected editor, and MCP-powered draft creation.";

test("shares public pages using the configured origin and a single preview image", async ({
  page,
  baseURL,
}) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-host": "untrusted.example" });
  for (const [path, type, title, summary] of [
    ["/", "website", site, description],
    [
      "/posts/notes-from-the-riverside",
      "article",
      "Notes from the riverside",
      "A short field note on the small changes you only notice on foot.",
    ],
    ["/posts/a-short-walk", "article", "A short walk before sunrise", description],
  ] as const) {
    await page.goto(path);
    const canonical = new URL(path, baseURL);
    await expect(page).toHaveTitle(type === "website" ? site : `${title} | ${site}`);
    await expect(page.locator('head link[rel="canonical"]')).toHaveJSProperty(
      "href",
      canonical.href,
    );
    const head = page.locator("head");
    for (const [name, content] of Object.entries({
      description: summary,
      "og:title": title,
      "og:description": summary,
      "og:type": type,
      "og:site_name": site,
      "twitter:card": "summary_large_image",
      "twitter:title": title,
      "twitter:description": summary,
    })) {
      const attr = name.startsWith("og:") ? "property" : "name";
      await expect(head.locator(`meta[${attr}="${name}"]`)).toHaveAttribute("content", content);
    }
    const url = await head.locator('meta[property="og:url"]').getAttribute("content");
    expect(new URL(url!).href).toBe(canonical.href);
    for (const selector of ['meta[property="og:image"]', 'meta[name="twitter:image"]']) {
      const image = new URL((await head.locator(selector).getAttribute("content"))!);
      expect(image.origin).toBe(canonical.origin);
      expect(image.pathname).toBe("/opengraph-image");
    }
  }
  const response = await page.request.get("/opengraph-image");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("image/png");
  const png = await response.body();
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
});

test("keeps draft and admin routes out of public metadata", async ({ page }) => {
  for (const path of ["/posts/private-reader-draft", "/admin/login"]) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(path === "/admin/login" ? 200 : 404);
    await expect(page.locator('head link[rel="canonical"]')).toHaveCount(0);
    await expect(page.locator('head meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    const metadata = await page
      .locator("head title, head meta")
      .evaluateAll((nodes) => nodes.map((node) => node.outerHTML));
    expect(metadata.join(" ")).not.toMatch(
      /Private draft fixture|private-reader-draft|Private\.|\/admin\//,
    );
  }
});
