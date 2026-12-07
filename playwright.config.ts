import { defineConfig, devices } from "@playwright/test";

const webOrigin = "http://127.0.0.1:3100";
const apiOrigin = "http://127.0.0.1:4100";

export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? "dot" : "list",
  use: {
    baseURL: webOrigin,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      name: "Next.js",
      command: "pnpm --filter @publication-hub/web start --hostname 127.0.0.1 --port 3100",
      url: webOrigin,
      timeout: 60_000,
      reuseExistingServer: false,
    },
    {
      name: "NestJS",
      command: "pnpm --filter @publication-hub/api start",
      env: { HOST: "127.0.0.1", PORT: "4100", DATABASE_URL: "" },
      url: `${apiOrigin}/api/health/live`,
      timeout: 60_000,
      reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
    },
  ],
  metadata: { apiOrigin },
});
