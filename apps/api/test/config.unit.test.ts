import { describe, expect, it } from "vitest";
import { readListenConfig } from "../src/config.ts";
import { readDatabaseUrl, requireTestDatabaseUrl } from "../src/database/config.ts";

describe("API listener", () => {
  it("defaults to the local-only listener", () => {
    expect(readListenConfig({})).toEqual({ host: "127.0.0.1", port: 4000 });
  });

  it("accepts a container host and custom port", () => {
    expect(readListenConfig({ HOST: "0.0.0.0", PORT: "4100" })).toEqual({
      host: "0.0.0.0",
      port: 4100,
    });
  });

  it.each(["", "0", "65536", "4.5", " 4000", "4000debug"])("rejects invalid port %j", (port) => {
    expect(() => readListenConfig({ PORT: port })).toThrow("PORT must be an integer");
  });

  it.each(["", "https://localhost", "127.0.0.1:4000", "host name"])(
    "rejects invalid host %j",
    (host) => {
      expect(() => readListenConfig({ HOST: host })).toThrow(
        "HOST must be an IP address or DNS hostname",
      );
    },
  );
});

describe("database configuration", () => {
  const testUrl = "postgresql://publication_hub_test:local@127.0.0.1:54330/publication_hub_test";

  it("leaves the database optional for liveness-only startup", () => {
    expect(readDatabaseUrl({})).toBeUndefined();
  });

  it("omits supplied connection strings from configuration errors", () => {
    const malformedUrl = "bad-scheme://user:sensitive@localhost/dev";
    expect(() => readDatabaseUrl({ DATABASE_URL: malformedUrl })).toThrow(
      /^DATABASE_URL must be a PostgreSQL URL with a host and database\.$/,
    );
  });

  it("requires an explicit test URL instead of using the development URL", () => {
    expect(() => requireTestDatabaseUrl({ DATABASE_URL: testUrl })).toThrow(
      "TEST_DATABASE_URL is required",
    );
  });

  it("accepts the dedicated test target and a separate development database", () => {
    expect(
      requireTestDatabaseUrl({
        TEST_DATABASE_URL: testUrl,
        DATABASE_URL: "postgresql://publication_hub:local@127.0.0.1:54329/publication_hub",
      }).href,
    ).toBe(testUrl);
  });

  it.each([
    testUrl,
    "postgresql://another-user:other-password@localhost:54330/other-name",
    "postgresql://alternate:other-password@127.0.0.1:54329/publication_hub_test",
  ])("rejects overlapping development targets (%#)", (developmentUrl) => {
    expect(() =>
      requireTestDatabaseUrl({ TEST_DATABASE_URL: testUrl, DATABASE_URL: developmentUrl }),
    ).toThrow("distinct from DATABASE_URL");
  });

  it.each([
    testUrl.replace("127.0.0.1", "example.com"),
    testUrl.replace("54330", "0"),
    testUrl.replace(":54330", ""),
    testUrl.replace("publication_hub_test:local", "publication_hub:local"),
    testUrl.replace(/publication_hub_test$/, "publication_hub"),
    `${testUrl}?host=other.example`,
  ])("rejects an unsafe test target (%#)", (url) => {
    expect(() => requireTestDatabaseUrl({ TEST_DATABASE_URL: url })).toThrow(
      "must use the publication_hub_test database and role",
    );
  });
});
