import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

let workspaceEnv = {};
try {
  workspaceEnv = parseEnv(readFileSync(new URL("../../../.env", import.meta.url), "utf8"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

const origin = URL.parse(
  process.env.PUBLIC_BASE_URL ?? workspaceEnv.PUBLIC_BASE_URL ?? "http://127.0.0.1:3000",
);
if (
  !origin ||
  origin.protocol !== "http:" ||
  !["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname) ||
  origin.port === "0" ||
  origin.href !== origin.origin + "/"
) {
  console.error("PUBLIC_BASE_URL must be a loopback HTTP origin for local web development.");
  process.exit(1);
}

const next = fileURLToPath(import.meta.resolve("next/dist/bin/next"));
const hostname = origin.hostname === "[::1]" ? "::1" : origin.hostname;
const apiOrigin = process.env.API_INTERNAL_ORIGIN ?? workspaceEnv.API_INTERNAL_ORIGIN;
const child = spawn(
  process.execPath,
  [next, "dev", ...process.argv.slice(2), "--hostname", hostname, "--port", origin.port || "80"],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      PUBLIC_BASE_URL: origin.origin,
      ...(apiOrigin !== undefined && { API_INTERNAL_ORIGIN: apiOrigin }),
    },
  },
);

for (const [signal, status] of [
  ["SIGINT", 130],
  ["SIGTERM", 143],
]) {
  process.on(signal, () => {
    process.exitCode = status;
    child.kill(signal);
  });
}

child.on("exit", (status) => {
  process.exitCode ??= status ?? 1;
});
