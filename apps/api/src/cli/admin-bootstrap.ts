import { parseArgs } from "node:util";
import { Logger } from "@nestjs/common";
import { AdminRepository } from "../auth/admin.repository.ts";
import { provisionAdmin } from "../auth/provision-admin.ts";
import { ConfigurationError } from "../config.ts";
import { readDatabaseUrl } from "../database/config.ts";
import { connectDatabase, DatabaseConnectionError } from "../database/connection.ts";
import { DatabaseService } from "../database/database.module.ts";
import {
  confirmLocalDevelopmentDatabase,
  readLocalDevelopmentDatabase,
} from "../database/local-development.ts";
import { createLogger } from "../observability/logger.ts";

function argumentsForBootstrap() {
  try {
    const { values } = parseArgs({
      options: {
        email: { type: "string" },
        "password-stdin": { type: "boolean" },
        "replace-local": { type: "boolean" },
      },
    });
    if (values.email && values["password-stdin"] && !process.stdin.isTTY) {
      return { email: values.email, replace: values["replace-local"] ?? false };
    }
  } catch {
    // parseArgs can include argument contents. Keep the usage error fixed.
  }
  throw new ConfigurationError(
    "Usage: pnpm admin:bootstrap --email <email> --password-stdin [--replace-local] with a private input stream.",
  );
}

async function readPassword() {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of process.stdin) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    bytes += buffer.length;
    if (bytes > 1024) throw new ConfigurationError("Password input is too large.");
    chunks.push(buffer);
  }
  const password = Buffer.concat(chunks)
    .toString("utf8")
    .replace(/\r?\n$/, "");
  if (/[\r\n]/.test(password) || password.includes("\0"))
    throw new ConfigurationError("Supply exactly one password on stdin.");
  return password;
}

try {
  Logger.overrideLogger(createLogger());
  const { email, replace } = argumentsForBootstrap();
  const url = replace
    ? readLocalDevelopmentDatabase("Administrator replacement")
    : readDatabaseUrl();
  if (!url)
    throw new ConfigurationError("DATABASE_URL is required for administrator provisioning.");
  const password = await readPassword();
  const connection = await connectDatabase(url);
  try {
    if (replace) await confirmLocalDevelopmentDatabase(connection.pool);
    await provisionAdmin(
      new AdminRepository(new DatabaseService(connection)),
      email,
      password,
      replace,
    );
    console.info(
      replace
        ? "Local administrator provisioned. Previous administrator sessions are invalid."
        : "Administrator provisioned.",
    );
  } finally {
    await connection.close();
  }
} catch (error) {
  console.error(
    error instanceof ConfigurationError || error instanceof DatabaseConnectionError
      ? error.message
      : "Administrator provisioning failed. Check database access and apply the migrations first.",
  );
  process.exitCode = 1;
}
