import { expect, test } from "@playwright/test";

const fixture = "/api/session-fixture";

test("browser session crosses the rewrite, supports protected mutations and reaches SSR", async ({
  page,
  context,
}) => {
  await page.goto("/session-fixture");
  await expect(page.getByText("Session unavailable")).toBeVisible();
  await page.goto("/");

  const created = await page.evaluate(async (url) => {
    const response = await fetch(url, { method: "POST" });
    return { status: response.status, ...(await response.json()) } as {
      status: number;
      marker?: string;
      csrfToken?: string;
    };
  }, fixture);
  expect(created.status).toBe(201);
  expect(created.marker).toBe("created");
  const token = created.csrfToken;
  if (!token) throw new Error("Expected a CSRF token.");

  const cookie = (await context.cookies()).find(({ name }) => name === "ph.local.sid");
  expect(cookie?.httpOnly).toBe(true);
  expect(cookie?.sameSite).toBe("Lax");
  expect(cookie?.secure).toBe(false);
  expect(await page.evaluate(() => document.cookie.includes("ph.local.sid"))).toBe(false);

  const state = await context.request.get(fixture);
  expect(state.status()).toBe(200);
  expect(await state.json()).toEqual({ marker: "created" });
  expect(state.headers()["cache-control"]).toBe("no-store");
  const ssr = await page.goto("/session-fixture");
  await expect(page.getByText("Session recognized")).toBeVisible();
  const html = await ssr?.text();
  expect(html?.includes(token)).toBe(false);
  expect(Boolean(cookie && html?.includes(cookie.value))).toBe(false);

  const rejectedHeaders: Record<string, string>[] = [
    { origin: "http://127.0.0.1:3100" },
    { origin: "http://127.0.0.1:3100", "x-csrf-token": "A".repeat(43) },
    { origin: "https://foreign.example.test", "x-csrf-token": token },
  ];
  for (const headers of rejectedHeaders) {
    const response = await context.request.patch(`${fixture}?check=roundtrip`, {
      headers,
      data: { marker: "updated" },
    });
    expect(response.status()).toBe(403);
    expect(await response.json()).toEqual({
      error: {
        code: "CSRF_INVALID",
        message: "Invalid request origin or CSRF token",
        requestId: expect.stringMatching(/^[a-f0-9-]{36}$/),
      },
    });
  }

  const updated = await page.evaluate(
    async ({ url, token }) => {
      const response = await fetch(`${url}?check=roundtrip`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": token },
        body: JSON.stringify({ marker: "updated" }),
      });
      return { status: response.status, body: (await response.json()) as unknown };
    },
    { url: fixture, token },
  );
  expect(updated).toEqual({ status: 200, body: { marker: "updated" } });
  expect(await (await context.request.get(fixture)).json()).toEqual({ marker: "updated" });

  const removed = await page.evaluate(
    async ({ url, token }) => {
      return (await fetch(url, { method: "DELETE", headers: { "X-CSRF-Token": token } })).status;
    },
    { url: fixture, token },
  );
  expect(removed).toBe(204);
  expect((await context.cookies()).some(({ name }) => name === "ph.local.sid")).toBe(false);
  expect((await context.request.get(fixture)).status()).toBe(401);
  if (cookie) await context.addCookies([cookie]);
  expect((await context.request.get(fixture)).status()).toBe(401);
  await page.reload();
  await expect(page.getByText("Session unavailable")).toBeVisible();
});

test("the SSR fixture is disabled in the normal web server", async ({ request }, info) => {
  const origin = String(info.config.metadata.fixtureDisabledOrigin);
  expect((await request.get(`${origin}/session-fixture`)).status()).toBe(404);
});

test("the App Router retry recovers from an unexpected server-rendering error", async ({
  page,
}) => {
  await page.setExtraHTTPHeaders({ "x-reader-fixture-error": "1" });
  await page.goto("/session-fixture");
  const retry = page.getByRole("button", { name: "Try again" });
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Something went wrong. Try again.",
  );
  await expect(page.getByText("Unexpected reader fixture rendering error")).toBeHidden();

  await page.setExtraHTTPHeaders({});
  await retry.click();

  await expect(page.getByText("Session unavailable")).toBeVisible();
  await expect(retry).toBeHidden();
  await expect(page).toHaveURL("/session-fixture");
});

test("SSR rejects replay of an expired PostgreSQL session cookie", async ({
  page,
  context,
  request,
}) => {
  const result = await context.request.post(`${fixture}?lifetime=short`, {
    headers: { origin: "http://127.0.0.1:3100" },
  });
  expect(result.status()).toBe(201);
  const supplied = result.headers()["set-cookie"]?.split(";")[0];
  if (!supplied?.startsWith("ph.local.sid=")) throw new Error("Expected a short-lived cookie.");

  await expect
    .poll(
      async () => {
        return (await request.get(fixture, { headers: { cookie: supplied } })).status();
      },
      { timeout: 7_000 },
    )
    .toBe(401);

  await context.addCookies([
    {
      name: "ph.local.sid",
      value: supplied.slice("ph.local.sid=".length),
      url: "http://127.0.0.1:3100",
      httpOnly: true,
    },
  ]);
  await page.goto("/session-fixture");
  await expect(page.getByText("Session unavailable")).toBeVisible();
});

test("a browser navigation from the other origin cannot issue a session", async ({
  page,
}, info) => {
  await page.goto(String(info.config.metadata.fixtureDisabledOrigin));
  const target = new URL(fixture, "http://127.0.0.1:3100").href;
  const posted = page.waitForResponse(
    (response) => response.url() === target && response.request().method() === "POST",
  );
  await page.evaluate((action) => {
    const form = document.createElement("form");
    form.action = action;
    form.method = "post";
    document.body.append(form);
    form.submit();
  }, target);
  const response = await posted;
  expect(response.status()).toBe(403);
  expect(await response.json()).toMatchObject({ error: { code: "CSRF_INVALID" } });
});
