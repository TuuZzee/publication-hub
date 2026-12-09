import type { Request } from "express";
import { expect, it } from "vitest";
import { readSeedDatabase } from "../src/cli/seed-data.ts";
import { readApiDocsEnabled } from "../src/config.ts";
import { isLocalProbe } from "../src/health/readiness.controller.ts";

it("only accepts explicit documentation opt-in outside production", () => {
  expect(readApiDocsEnabled({})).toBe(false);
  expect(readApiDocsEnabled({ NODE_ENV: "production" })).toBe(false);
  expect(readApiDocsEnabled({ ENABLE_API_DOCS: "true" })).toBe(true);
  expect(() => readApiDocsEnabled({ ENABLE_API_DOCS: "True" })).toThrow("must be true or false");
  expect(() => readApiDocsEnabled({ NODE_ENV: "production", ENABLE_API_DOCS: "true" })).toThrow(
    "must be false in production",
  );
});

it("trusts the readiness probe's socket peer and rejects forwarding headers", () => {
  const probe = (remoteAddress: string, headers: Request["headers"] = {}) =>
    isLocalProbe({ socket: { remoteAddress } as Request["socket"], headers });
  for (const address of ["127.0.0.1", "::1", "::ffff:127.0.0.1"]) expect(probe(address)).toBe(true);
  expect(probe("192.0.2.1", { authorization: "Bearer spoof", "x-internal": "true" })).toBe(false);
  expect(probe("192.0.2.1", { "x-forwarded-for": "127.0.0.1" })).toBe(false);
  expect(probe("127.0.0.1", { forwarded: "for=127.0.0.1" })).toBe(false);
});

it("accepts only the dedicated local development seed target", () => {
  const DATABASE_URL = "postgresql://publication_hub:fixture@127.0.0.1:54329/publication_hub";
  expect(readSeedDatabase({ DATABASE_URL }).hostname).toBe("127.0.0.1");
  for (const env of [
    { NODE_ENV: "production" },
    { DATABASE_URL: DATABASE_URL.replace("127.0.0.1", "db.example.test") },
    { PUBLIC_BASE_URL: "https://example.test" },
    { DATABASE_URL: `${DATABASE_URL}?sslmode=require` },
  ])
    expect(() => readSeedDatabase({ DATABASE_URL, ...env })).toThrow(
      "local Compose development database",
    );
});
