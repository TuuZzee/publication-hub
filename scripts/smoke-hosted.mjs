import { parseArgs } from "node:util";
import { isIP } from "node:net";

function requireCheck(valid, label) {
  if (!valid) throw new Error(label);
  console.info(`PASS ${label}`);
}

async function main() {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        origin: { type: "string" },
        "published-slug": { type: "string" },
        "draft-slug": { type: "string" },
        local: { type: "boolean" },
        "test-session": { type: "boolean" },
      },
    }));
  } catch {
    throw new Error(
      "Use --origin plus optional --local, --published-slug, --draft-slug or --test-session.",
    );
  }
  const target = URL.parse(values.origin ?? "");
  const host = target?.hostname.replace(/^\[|\]$|\.$/g, "");
  const loopback =
    host === "localhost" ||
    host === "::1" ||
    /^::ffff:7f[0-9a-f]{2}:/.test(host ?? "") ||
    (host?.startsWith("127.") && isIP(host) === 4);
  if (
    !target ||
    target.username ||
    target.password ||
    target.href !== target.origin + "/" ||
    (values.local
      ? !loopback || !["https:", "http:"].includes(target.protocol)
      : loopback || target.protocol !== "https:")
  ) {
    throw new Error("Supply an explicit HTTPS origin. --local is restricted to a loopback origin.");
  }
  const origin = target.origin;
  const email = process.env.PH_SMOKE_ADMIN_EMAIL;
  const password = process.env.PH_SMOKE_ADMIN_PASSWORD;
  if (values["test-session"] && (!email || !password || target.protocol !== "https:")) {
    throw new Error(
      "--test-session requires HTTPS and both disposable administrator environment variables.",
    );
  }

  async function request(path, options) {
    try {
      return await fetch(origin + path, {
        ...options,
        redirect: "manual",
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new Error("Request failed. Check deployment, DNS and certificate trust.");
    }
  }
  async function json(response) {
    try {
      return await response.json();
    } catch {
      throw new Error("Expected a JSON response.");
    }
  }

  const home = await request("/");
  requireCheck(
    home.status === 200 && (await home.text()).includes("Publishing Hub"),
    "public homepage",
  );
  for (const path of ["/health/live", "/api/health/live"]) {
    const response = await request(path);
    requireCheck(response.status === 200 && (await json(response)).status === "ok", path);
  }
  const list = await request("/api/posts?limit=1");
  requireCheck(list.status === 200 && Array.isArray((await json(list)).data), "published list");
  requireCheck(
    list.headers.get("x-content-type-options") === "nosniff" &&
      list.headers.get("referrer-policy") === "no-referrer" &&
      list.headers.has("x-request-id") &&
      list.headers.get("cache-control")?.includes("no-store"),
    "API security and cache headers",
  );
  if (values["published-slug"]) {
    const response = await request("/api/posts/" + encodeURIComponent(values["published-slug"]));
    requireCheck(
      response.status === 200 && (await json(response)).slug === values["published-slug"],
      "published article",
    );
  }
  const missing = await request("/api/posts/" + crypto.randomUUID());
  requireCheck(missing.status === 404, "missing post");
  if (values["draft-slug"]) {
    const response = await request("/api/posts/" + encodeURIComponent(values["draft-slug"]));
    requireCheck(response.status === 404, "draft is private");
  }
  const anonymous = await request("/api/admin/posts");
  requireCheck(
    anonymous.status === 401 && anonymous.headers.get("cache-control") === "no-store",
    "anonymous administrator denial",
  );
  const adminPage = await request("/admin/posts");
  requireCheck(
    [303, 307, 308].includes(adminPage.status) &&
      URL.parse(adminPage.headers.get("location") ?? "", origin)?.pathname === "/admin/login",
    "anonymous administrator redirect",
  );
  requireCheck(
    (await request("/internal/health/ready")).status === 404,
    "readiness route excluded from the public origin",
  );

  if (values["test-session"]) {
    const login = await request("/api/auth/login", {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    requireCheck(login.status === 200, "administrator login");
    const raw = login.headers.getSetCookie().find((entry) => entry.startsWith("__Host-ph.sid="));
    const cookie = raw?.split(";")[0];
    const session = await json(login);
    try {
      requireCheck(
        raw &&
          /;\s*Secure(?:;|$)/i.test(raw) &&
          /;\s*HttpOnly(?:;|$)/i.test(raw) &&
          /;\s*SameSite=Lax(?:;|$)/i.test(raw) &&
          /;\s*Path=\/(?:;|$)/i.test(raw) &&
          !/;\s*Domain=/i.test(raw),
        "secure host-only session cookie",
      );
      const current = await request("/api/auth/session", { headers: { cookie } });
      requireCheck(
        current.status === 200 && (await json(current)).authenticated === true,
        "session roundtrip",
      );
      requireCheck(
        (await request("/api/admin/posts", { headers: { cookie } })).status === 200,
        "administrator post list",
      );
      const page = await request("/admin/posts", { headers: { cookie } });
      requireCheck(page.status === 200, "administrator page with session");
      requireCheck(
        page.headers.get("cache-control")?.includes("no-store"),
        "administrator page is uncached",
      );
      for (const [headers, label] of [
        [{ cookie, origin }, "missing CSRF is rejected"],
        [
          { cookie, origin: "https://other-origin.invalid", "x-csrf-token": session.csrfToken },
          "foreign origin is rejected",
        ],
      ]) {
        const response = await request("/api/auth/logout", { method: "POST", headers });
        requireCheck(
          response.status === 403 && (await json(response)).error?.code === "CSRF_INVALID",
          label,
        );
      }
    } finally {
      if (cookie && typeof session.csrfToken === "string") {
        const logout = await request("/api/auth/logout", {
          method: "POST",
          headers: { cookie, origin, "x-csrf-token": session.csrfToken },
        });
        requireCheck(logout.status === 204, "administrator logout");
        requireCheck(
          (await request("/api/admin/posts", { headers: { cookie } })).status === 401,
          "ended session denied",
        );
      }
    }
  }
  console.info(
    "Inspect Railway networking separately to confirm API and PostgreSQL have no public domain or TCP proxy.",
  );
}

try {
  await main();
} catch (error) {
  console.error(`FAIL ${error.message}`);
  process.exitCode = 1;
}
