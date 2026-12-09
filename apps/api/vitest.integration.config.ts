import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    setupFiles: ["./test/integration-setup.ts"],
    include: ["test/**/*.integration.test.ts"],
    hookTimeout: 20_000,
    testTimeout: 15_000,
  },
});
