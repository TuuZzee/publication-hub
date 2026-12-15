import { randomBytes } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";
import { generateDraftToken, hashDraftToken } from "./apps/api/src/integrations/draft-token";

const webOrigin = "http://127.0.0.1:3100";
const apiOrigin = "http://127.0.0.1:4100";
const fixtureDisabledOrigin = "http://127.0.0.1:3101";
const unavailableOrigin = "http://127.0.0.1:3102";
const emptyApiOrigin = "http://127.0.0.1:4101";
const rateLimitApiOrigin = "http://127.0.0.1:4102";
process.env.PH_E2E_ADMIN_EMAIL = "browser-admin@example.test";
process.env.PH_E2E_ADMIN_PASSWORD ??= randomBytes(32).toString("base64url");

process.env.PH_E2E_DRAFT_TOKEN ??= generateDraftToken();
process.env.PH_E2E_MCP_TOKEN ??= generateDraftToken();
process.env.PH_E2E_EXPIRED_MCP_TOKEN ??= generateDraftToken();

const webEnv = { API_INTERNAL_ORIGIN: apiOrigin, PUBLIC_BASE_URL: webOrigin };

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  timeout: 30_000,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? "dot" : "list",
  use: { baseURL: webOrigin },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      name: "Next.js",
      command: "pnpm --filter @publication-hub/web start --hostname 127.0.0.1 --port 3100",
      env: { ...webEnv, ENABLE_SESSION_FIXTURE: "1" },
      url: webOrigin,
      timeout: 60_000,
      reuseExistingServer: false,
    },
    {
      name: "Next.js (fixture disabled)",
      command: "pnpm --filter @publication-hub/web start --hostname 127.0.0.1 --port 3101",
      env: {
        API_INTERNAL_ORIGIN: emptyApiOrigin,
        PUBLIC_BASE_URL: fixtureDisabledOrigin,
        ENABLE_SESSION_FIXTURE: "0",
      },
      url: fixtureDisabledOrigin,
      timeout: 60_000,
      reuseExistingServer: false,
    },
    {
      name: "Next.js (API unavailable)",
      command: "pnpm --filter @publication-hub/web start --hostname 127.0.0.1 --port 3102",
      env: { API_INTERNAL_ORIGIN: "http://127.0.0.1:1", PUBLIC_BASE_URL: unavailableOrigin },
      port: 3102,
      timeout: 60_000,
      reuseExistingServer: false,
    },
    {
      name: "NestJS",
      command: "pnpm --filter @publication-hub/api start:fixture",
      env: {
        NODE_ENV: "test",
        ENABLE_API_DOCS: "true",
        PH_E2E_READER_FIXTURE: "1",
        PH_E2E_DRAFT_HASH: hashDraftToken(process.env.PH_E2E_DRAFT_TOKEN),
        PH_E2E_DRAFT_TOKEN: "",
        PH_E2E_MCP_TOKEN: "",
        PH_E2E_EXPIRED_MCP_TOKEN: "",
        PH_E2E_MCP_HASH: hashDraftToken(process.env.PH_E2E_MCP_TOKEN),
        PH_E2E_EXPIRED_MCP_HASH: hashDraftToken(process.env.PH_E2E_EXPIRED_MCP_TOKEN),
        HOST: "127.0.0.1",
        PORT: "4100",
        PUBLIC_BASE_URL: webOrigin,
        SESSION_SECRET: randomBytes(32).toString("base64url"),
        TRUSTED_PROXY_IP: "",
        PH_E2E_ADMIN_EMAIL: process.env.PH_E2E_ADMIN_EMAIL,
        PH_E2E_ADMIN_PASSWORD: process.env.PH_E2E_ADMIN_PASSWORD,
      },
      url: `${apiOrigin}/api/health/live`,
      timeout: 60_000,
      reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
    },
    {
      name: "NestJS (empty reader)",
      command: "pnpm --filter @publication-hub/api start:fixture",
      env: {
        NODE_ENV: "test",
        HOST: "127.0.0.1",
        PORT: "4101",
        PUBLIC_BASE_URL: fixtureDisabledOrigin,
        SESSION_SECRET: randomBytes(32).toString("base64url"),
        TRUSTED_PROXY_IP: "",
        PH_E2E_READER_FIXTURE: "",
        PH_E2E_ADMIN_EMAIL: process.env.PH_E2E_ADMIN_EMAIL,
        PH_E2E_ADMIN_PASSWORD: process.env.PH_E2E_ADMIN_PASSWORD,
      },
      url: `${emptyApiOrigin}/api/health/live`,
      timeout: 60_000,
      reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
    },
    {
      name: "NestJS (login rate limit)",
      command: "pnpm --filter @publication-hub/api start:fixture",
      env: {
        NODE_ENV: "test",
        HOST: "127.0.0.1",
        PORT: "4102",
        PUBLIC_BASE_URL: webOrigin,
        SESSION_SECRET: randomBytes(32).toString("base64url"),
        TRUSTED_PROXY_IP: "",
        PH_E2E_READER_FIXTURE: "",
        PH_E2E_ADMIN_EMAIL: process.env.PH_E2E_ADMIN_EMAIL,
        PH_E2E_ADMIN_PASSWORD: process.env.PH_E2E_ADMIN_PASSWORD,
      },
      url: `${rateLimitApiOrigin}/api/health/live`,
      timeout: 60_000,
      reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
    },
  ],
  metadata: {
    apiOrigin,
    emptyApiOrigin,
    fixtureDisabledOrigin,
    unavailableOrigin,
    rateLimitApiOrigin,
  },
});
