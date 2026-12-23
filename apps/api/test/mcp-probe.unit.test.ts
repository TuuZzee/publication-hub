import { expect, it } from "vitest";
import { probeConfig, rejectProbeSettings } from "../src/mcp/probe.ts";
import { randomBytes } from "node:crypto";

import { limitResult } from "../src/mcp/transport.ts";

const url = new URL(
  "postgresql://publication_hub_test:temporary@127.0.0.1:54330/publication_hub_test",
);

it("stops streaming once the cumulative result exceeds one MiB", async () => {
  async function* source() {
    yield new Uint8Array(1024 * 1024);
    yield new Uint8Array(1);
  }
  const stream = limitResult(source());
  expect((await stream.next()).done).toBe(false);
  await expect(stream.next()).rejects.toThrow("Result limit");
});

const env = {
  NODE_ENV: "test",
  HOST: "127.0.0.1",
  PUBLIC_BASE_URL: "https://fixture.example.test",
  TEST_DATABASE_URL: url.href,
  WEB_PROXY_SECRET: randomBytes(32).toString("base64url"),
  PH_PROBE_ISSUER: "https://fixture.authkit.app",
  PH_PROBE_MODE: "read",
  PH_PROBE_CLIENT: "client",
  PH_PROBE_SUBJECT: "user",
  PH_PROBE_CONSENT: "sid",
  PH_PROBE_UNTIL: new Date(Date.now() + 300000).toISOString(),
};
it("ordinary startup refuses every probe setting, even with the route off", () => {
  for (const key of ["PH_PROBE_MODE", "PH_PROBE_MOCK", "PH_PROBE_ISSUER", "PH_PROBE_CONSENT"]) {
    expect(() => rejectProbeSettings({ NODE_ENV: "production", [key]: "off" })).toThrow();
  }
});
it("requires a bounded, exact test-only binding on the disposable database", () => {
  expect(probeConfig(env, url).resource).toBe(env.PUBLIC_BASE_URL + "/api/mcp");
  for (const patch of [
    { NODE_ENV: "production" },
    { HOST: "::" },
    { DATABASE_URL: url.href },
    { PUBLIC_BASE_URL: "http://fixture.test" },
    { PH_PROBE_UNTIL: new Date(0).toISOString() },
    { PH_PROBE_MODE: "all" },
    { PH_PROBE_SUBJECT: "" },
    { PH_PROBE_CONSENT: undefined },
    { PH_PROBE_ISSUER: "https://fixture.authkit.app.example.org" },
    { TEST_DATABASE_URL: url.href.replace("127.0.0.1", "db.example.test") },
  ]) {
    expect(() => probeConfig({ ...env, ...patch }, url)).toThrow();
  }
  expect(() => probeConfig(env, new URL("postgresql://localhost/live"))).toThrow();
});
