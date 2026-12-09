import { expect, test } from "@playwright/test";

test("administrator login, protected writes and logout through the Next.js rewrite", async ({
  page,
  context,
}) => {
  const email = process.env.PH_E2E_ADMIN_EMAIL;
  const password = process.env.PH_E2E_ADMIN_PASSWORD;
  if (!email || !password) throw new Error("The browser administrator fixture is missing.");
  await page.goto("/");
  const call = (path: string, method = "GET", input?: unknown, csrf?: string) =>
    page.evaluate(
      async ({ path, method, input, csrf }) => {
        const headers = new Headers();
        if (input !== undefined) headers.set("content-type", "application/json");
        if (csrf) headers.set("x-csrf-token", csrf);
        const response = await fetch(path, {
          method,
          headers,
          body: input === undefined ? undefined : JSON.stringify(input),
        });
        return {
          status: response.status,
          cache: response.headers.get("cache-control"),
          body: response.status === 204 ? null : await response.json(),
        };
      },
      { path, method, input, csrf },
    );

  const draft = {
    title: "Browser-tested draft",
    slug: "browser-tested-draft",
    body: "# A browser fixture",
  };
  expect((await call("/api/admin/posts", "POST", draft)).status).toBe(401);
  const login = await call("/api/auth/login", "POST", { email, password });
  expect(login.status).toBe(200);
  expect(login.cache).toBe("no-store");
  expect(login.body).toMatchObject({ authenticated: true, administrator: { email } });
  const token = login.body.csrfToken as string;
  expect(token.length).toBe(43);
  const cookie = (await context.cookies()).find(({ name }) => name === "ph.local.sid");
  expect(cookie?.httpOnly).toBe(true);
  expect(await page.evaluate(() => document.cookie.includes("ph.local.sid"))).toBe(false);

  expect((await call("/api/auth/session")).body).toMatchObject({
    authenticated: true,
    administrator: { email },
  });
  expect((await call("/api/admin/posts")).status).toBe(200);
  expect((await call("/api/admin/posts", "POST", draft, "A".repeat(43))).status).toBe(403);
  expect((await call("/api/admin/posts", "POST", draft, token)).status).toBe(201);
  expect((await call("/api/posts/" + draft.slug)).status).toBe(404);
  expect((await call("/api/auth/logout", "POST", undefined, token)).status).toBe(204);
  expect((await call("/api/auth/session")).body).toEqual({ authenticated: false });
  if (cookie) await context.addCookies([cookie]);
  expect((await call("/api/admin/posts")).status).toBe(401);
});
