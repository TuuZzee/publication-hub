import { constants } from "node:fs";
import { access, link, mkdir, mkdtemp, open, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { Logger } from "@nestjs/common";
import { ConfigurationError } from "../config.ts";
import { connectDatabase, DatabaseConnectionError } from "../database/connection.ts";
import { DatabaseService } from "../database/database.module.ts";
import {
  confirmLocalDevelopmentDatabase,
  readLocalDevelopmentDatabase,
} from "../database/local-development.ts";
import { ApiCredentialsRepository } from "../integrations/api-credentials.repository.ts";
import { isDraftToken } from "../integrations/draft-token.ts";

const entrypoint = fileURLToPath(new URL("../../../mcp/dist/main.js", import.meta.url));

const assignment = "PH_MCP_API_KEY=";

function credentialPath(args: string[]) {
  try {
    const { values, tokens } = parseArgs({
      args,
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
  // Check permissions and read from the same descriptor without following a final symlink.
  const file = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  ).catch((error: unknown) => {
    if (error instanceof Error && "code" in error) {
      if (error.code === "ENOENT") return undefined;
      if (error.code === "ELOOP") {
        throw new ConfigurationError(
          "Credential files must be regular files. Choose a file instead of a symlink.",
        );
      }
    }
    throw error;
  });
  if (!file) return false;
  try {
    const attributes = await file.stat();
    if (!attributes.isFile() || (attributes.mode & 0o077) !== 0) {
      throw new ConfigurationError("Use a private regular credential file with mode 0600.");
    }
    // A canonical assignment is shorter than this buffer, even with a final newline.
    const { buffer, bytesRead } = await file.read(Buffer.alloc(128));
    const line = buffer.toString("utf8", 0, bytesRead).replace(/\n$/, "");
    if (!line.startsWith(assignment) || !isDraftToken(line.slice(assignment.length))) {
      throw new ConfigurationError(
        "The credential file must contain one canonical PH_MCP_API_KEY assignment. Choose a new file with --credential-file <new-absolute-path>.",
      );
    }
    return true;
  } finally {
    await file.close();
  }
}

async function issueToFile(path: string, env: NodeJS.ProcessEnv) {
  const url = readLocalDevelopmentDatabase("Local MCP setup", env);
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
        await writeFile(file, `${assignment}${token}\n`, { flag: "wx", mode: 0o600 });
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

export async function setupLocalMcp(
  args: string[],
  env: NodeJS.ProcessEnv,
  mcpEntrypoint = entrypoint,
): Promise<number> {
  try {
    Logger.overrideLogger(false);
    const path = credentialPath(args);
    const origin = URL.parse(env.PUBLIC_BASE_URL ?? "http://127.0.0.1:3000");
    if (
      !origin ||
      origin.protocol !== "http:" ||
      !["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname) ||
      origin.port === "0" ||
      origin.href !== origin.origin + "/"
    ) {
      throw new ConfigurationError("PUBLIC_BASE_URL must be a local HTTP loopback origin.");
    }
    await access(mcpEntrypoint).catch(() => {
      throw new ConfigurationError(
        "Build the workspace with pnpm build before setting up local MCP.",
      );
    });
    if (await hasPrivateCredential(path)) {
      console.error(
        "Reusing the existing credential file. Expiry and revocation are checked when the key is used. If create_draft returns INVALID_API_KEY, rerun setup with --credential-file <new-absolute-path> and restart Codex with the new configuration.",
      );
    } else {
      await issueToFile(path, env);
    }

    console.log(`[mcp_servers.publishing-hub]
command = "node"
args = ${JSON.stringify([`--env-file=${path}`, mcpEntrypoint])}

[mcp_servers.publishing-hub.env]
PH_MCP_API_BASE_URL = ${JSON.stringify(origin.origin)}`);
    return 0;
  } catch (error) {
    console.error(
      error instanceof ConfigurationError || error instanceof DatabaseConnectionError
        ? error.message
        : "Local MCP setup failed. Check the credential file permissions and local database migrations.",
    );
    return 1;
  }
}

if (import.meta.main) {
  process.exitCode = await setupLocalMcp(process.argv.slice(2), process.env);
}
