import { expect, it } from "vitest";
import { readMcpConfig } from "../src/config.js";

it.each([
  ["https://example.test/", "https://example.test"],
  ["http://127.0.0.1:3000", "http://127.0.0.1:3000"],
  ["http://localhost:3000", "http://localhost:3000"],
  ["http://[::1]:3000", "http://[::1]:3000"],
])("accepts origin %s", (value, origin) => {
  expect(readMcpConfig({ PH_MCP_API_BASE_URL: value })).toEqual({ origin, apiKey: undefined });
});

it("defaults to the local web origin and accepts an optional credential", () => {
  expect(readMcpConfig({})).toEqual({ origin: "http://127.0.0.1:3000", apiKey: undefined });
  expect(readMcpConfig({ PH_MCP_API_KEY: "fixture-token" }).apiKey).toBe("fixture-token");
});

it.each([
  "",
  "invalid",
  "file:///tmp",
  "http://example.test",
  "http://127.1",
  "http://127.0.0.1:0",
  "https://user:password@example.test",
  "https://@example.test",
  "https://example.test/path",
  "https://example.test/.",
  "https://example.test?",
  "https://example.test#",
  "https://example.test\\",
  " https://example.test",
])("rejects an unsafe origin (%s)", (value) => {
  expect(() => readMcpConfig({ PH_MCP_API_BASE_URL: value })).toThrow(
    "PH_MCP_API_BASE_URL must be an HTTPS origin or a local HTTP loopback origin.",
  );
});
