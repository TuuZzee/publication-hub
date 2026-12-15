import { access, link, lstat, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, parseEnv } from "node:util";
import { Logger } from "@nestjs/common";
import { ConfigurationError } from "../config.ts";
import { connectDatabase, DatabaseConnectionError } from "../database/connection.ts";
import { DatabaseService } from "../database/database.module.ts";
import {
  confirmLocalDevelopmentDatabase,
  readLocalDevelopmentDatabase,
} from "../database/local-development.ts";
import { ApiCredentialsRepository } from "../integrations/api-credentials.repository.ts";

const entrypoint = fileURLToPath(new URL("../../../mcp/dist/main.js", import.meta.url));

function credentialPath() {
  try {
    const { values, tokens } = parseArgs({
      options: { "credential-file": { type: "string" } },
      tokens: true,
    });
    const file = values["credential-file"];
    if (!tokens.length) return join(homedir(), ".codex", "publishing-hub.env");
    if (tokens.length === 1 && file && isAbsolute(file)) return file;
  } catch {
    // Argument parser messages can include user-supplied values.
  }
  throw new ConfigurationError("Use pnpm mcp:setup-local [--credential-file <absolute-path>].");
}

async function hasPrivateCredential(path: string) {
  const file = await lstat(path).catch((error: unknown) => {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  });
  if (!file) return false;
  if (!file.isFile() || (file.mode & 0o077) !== 0) {
    throw new ConfigurationError("Use a private regular credential file with mode 0600.");
  }
  if (!parseEnv(await readFile(path, "utf8")).PH_MCP_API_KEY?.trim()) {
    throw new ConfigurationError(
      "The existing credential file has no PH_MCP_API_KEY. Choose a new file.",
    );
  }
  return true;
}

async function issueToFile(path: string) {
  const url = readLocalDevelopmentDatabase("Local MCP setup");
  const directory = dirname(path);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const staging = await mkdtemp(join(directory, ".publishing-hub-"));

  try {
    const connection = await connectDatabase(url);
    try {
      await confirmLocalDevelopmentDatabase(connection.pool);
      const credentials = new ApiCredentialsRepository(new DatabaseService(connection));
      const { id, token, expiresAt } = await credentials.issue(30);
      try {
        const file = join(staging, "credential.env");
        await writeFile(file, `PH_MCP_API_KEY=${token}\n`, { flag: "wx", mode: 0o600 });
        // Place the complete file at its final path only if another setup has not won the race.
        await link(file, path);
      } catch {
        try {
          await credentials.revoke(id);
        } catch {
          console.error(`Could not revoke the unused credential. Credential ID: ${id}`);
        }
        throw new ConfigurationError(
          "Could not save the credential file. Check permissions or rerun setup.",
        );
      }
      console.error(`Credential ID: ${id}\nExpires at: ${expiresAt.toISOString()}`);
    } finally {
      await connection.close();
    }
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

try {
  Logger.overrideLogger(false);
  const path = credentialPath();
  const origin = URL.parse(process.env.PUBLIC_BASE_URL ?? "http://127.0.0.1:3000");
  if (
    !origin ||
    origin.protocol !== "http:" ||
    !["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname) ||
    origin.port === "0" ||
    origin.href !== origin.origin + "/"
  ) {
    throw new ConfigurationError("PUBLIC_BASE_URL must be a local HTTP loopback origin.");
  }
  await access(entrypoint).catch(() => {
    throw new ConfigurationError(
      "Build the workspace with pnpm build before setting up local MCP.",
    );
  });
  if (await hasPrivateCredential(path)) {
    console.error("Reusing the existing credential file.");
  } else {
    await issueToFile(path);
  }

  console.log(`[mcp_servers.publishing-hub]
command = "node"
args = ${JSON.stringify([`--env-file=${path}`, entrypoint])}

[mcp_servers.publishing-hub.env]
PH_MCP_API_BASE_URL = ${JSON.stringify(origin.origin)}`);
} catch (error) {
  console.error(
    error instanceof ConfigurationError || error instanceof DatabaseConnectionError
      ? error.message
      : "Local MCP setup failed. Check the credential file permissions and local database migrations.",
  );
  process.exitCode = 1;
}
