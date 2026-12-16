import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { readSessionConfig } from "../src/session/config.ts";

const secret = randomBytes(32).toString("base64url");
const env = { SESSION_SECRET: secret, PUBLIC_BASE_URL: "http://127.0.0.1:3000" };

it("keeps sessions off for development liveness without a database", () => {
  expect(readSessionConfig(false, {})).toBeUndefined();
  expect(() => readSessionConfig(false, { NODE_ENV: "production" })).toThrow("DATABASE_URL");
});

it("requires an appropriately sized session secret and a fixed origin", () => {
  for (const SESSION_SECRET of [undefined, "too-short", " ".repeat(43)]) {
    expect(() => readSessionConfig(true, { ...env, SESSION_SECRET })).toThrow("SESSION_SECRET");
  }
  for (const PUBLIC_BASE_URL of [undefined, "https://example.test/path", "http://example.test"]) {
    expect(() => readSessionConfig(true, { ...env, PUBLIC_BASE_URL })).toThrow("PUBLIC_BASE_URL");
  }
  expect(() => readSessionConfig(true, { ...env, NODE_ENV: "production" })).toThrow(
    "PUBLIC_BASE_URL",
  );
  expect(() => readSessionConfig(true, { ...env, TRUSTED_PROXY_IP: "127.0.0.1" })).toThrow(
    "TRUSTED_PROXY_IP",
  );
});

it("uses distinct cookie names and retains safe cookie options in HTTPS mode", () => {
  expect(readSessionConfig(true, env)).toMatchObject({
    cookieName: "ph.local.sid",
    cookie: { httpOnly: true, secure: false, sameSite: "lax", path: "/" },
  });
  expect(
    readSessionConfig(true, {
      ...env,
      NODE_ENV: "production",
      PUBLIC_BASE_URL: "https://example.test",
      TRUSTED_PROXY_IP: "127.0.0.1",
    }),
  ).toMatchObject({
    cookieName: "__Host-ph.sid",
    cookie: { httpOnly: true, secure: true, sameSite: "lax", path: "/" },
  });
});

it("restricts Web proxy proof to a distinct secret for HTTPS and one trust mechanism", () => {
  const webProxySecret = randomBytes(32).toString("base64url");
  const production = { ...env, NODE_ENV: "production", PUBLIC_BASE_URL: "https://example.test" };
  expect(
    readSessionConfig(true, { ...production, WEB_PROXY_SECRET: webProxySecret }),
  ).toMatchObject({
    webProxySecret,
    cookieName: "__Host-ph.sid",
  });
  for (const invalid of [
    { ...production, WEB_PROXY_SECRET: "too-short" },
    { ...production, WEB_PROXY_SECRET: secret },
    { ...production, WEB_PROXY_SECRET: webProxySecret, TRUSTED_PROXY_IP: "127.0.0.1" },
    { ...env, WEB_PROXY_SECRET: webProxySecret },
  ]) {
    expect(() => readSessionConfig(true, invalid)).toThrow("WEB_PROXY_SECRET");
  }
});
