import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { test } from "node:test";
import { createIngress } from "../apps/web/scripts/production.mjs";

const secret = randomBytes(32).toString("base64url");

test("ambiguous authorization stops before the upstream handler", () => {
  const ingress = createIngress(() => assert.fail("request reached the upstream"), secret);
  for (const authorization of [["fixture", "fixture"], ["first", "second"], ["first, second"]]) {
    const request = { url: "/api/integrations/drafts", headersDistinct: { authorization } };
    const response = {
      writeHead(status, headers) {
        assert.equal(status, 400);
        assert.equal(headers["Cache-Control"], "no-store");
        this.requestId = headers["X-Request-Id"];
      },
      end(body) {
        const { error } = JSON.parse(body);
        assert.equal(error.code, "REQUEST_REJECTED");
        assert.equal(error.requestId, this.requestId);
        assert.equal(body.includes("fixture"), false);
      },
    };
    ingress(request, response);
  }
});

test("production ingress strips caller forwarding and bounds write routes independently", async (t) => {
  let now = 1;
  let forwarded = 0;
  const server = createServer(
    createIngress(
      async (request, response) => {
        forwarded++;
        const verified = request.headers["x-ph-web-proxy"] === secret;
        const stripped = !request.headers.forwarded && !request.headers["x-forwarded-for"];
        response.writeHead(verified && stripped ? 204 : 403).end();
      },
      secret,
      () => now,
    ),
  );
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const login = "/api/auth/login";
  const drafts = "/api/integrations/drafts";
  const send = (path) =>
    fetch(origin + path, {
      method: "POST",
      headers: { "x-forwarded-proto": "https", forwarded: "fixture", "x-forwarded-for": "fixture" },
    });
  const unverified = await fetch(origin + "/api/auth/session", {
    headers: { "x-ph-web-proxy": secret, "x-forwarded-proto": "https,http" },
  });
  assert.equal(unverified.status, 403);
  for (const [path, limit] of [
    [login, 30],
    [drafts, 60],
  ]) {
    const results = await Promise.all(Array.from({ length: limit + 1 }, () => send(path)));
    assert.equal(results.filter((response) => response.status === 204).length, limit);
    const rejected = results.find((response) => response.status === 429);
    assert.equal(rejected?.headers.get("retry-after"), "60");
    assert.equal((await rejected.json()).error.code, "RATE_LIMITED");
  }
  assert.equal(forwarded, 91);
  now += 60_000;
  assert.equal((await send(login)).status, 204);
  assert.equal((await send(drafts)).status, 204);
  assert.deepEqual(await (await fetch(origin + "/health/live")).json(), { status: "ok" });
  assert.equal(forwarded, 93);
});
