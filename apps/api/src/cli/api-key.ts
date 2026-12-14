import { parseArgs } from "node:util";
import { Logger } from "@nestjs/common";
import { z } from "zod";
import { ConfigurationError } from "../config.ts";
import { readDatabaseUrl } from "../database/config.ts";
import { connectDatabase, DatabaseConnectionError } from "../database/connection.ts";
import { DatabaseService } from "../database/database.module.ts";
import {
  ApiCredentialsRepository,
  maximumCredentialDays,
} from "../integrations/api-credentials.repository.ts";

function readOperation([operation, ...args]: string[]) {
  try {
    if (operation === "issue") {
      const { values, tokens } = parseArgs({
        args,
        options: { "expires-in-days": { type: "string" } },
        tokens: true,
      });
      const value = values["expires-in-days"];
      const days = Number(value);
      if (
        tokens.length === 1 &&
        value &&
        /^[1-9][0-9]{0,2}$/.test(value) &&
        days <= maximumCredentialDays
      ) {
        return { operation, days } as const;
      }
    }
    if (operation === "revoke") {
      const { values, tokens } = parseArgs({
        args,
        options: { id: { type: "string" } },
        tokens: true,
      });
      const id = z.uuid().safeParse(values.id);
      if (tokens.length === 1 && id.success) return { operation, id: id.data } as const;
    }
  } catch {
    // Parser errors may contain the supplied argument.
  }
  throw new ConfigurationError(
    `Use pnpm api-key:issue --expires-in-days <1-${maximumCredentialDays}> or pnpm api-key:revoke --id <credential-uuid>.`,
  );
}

try {
  const input = readOperation(process.argv.slice(2));
  // Standard output is reserved for the one-time token.
  Logger.overrideLogger(false);
  const url = readDatabaseUrl();
  if (!url) throw new ConfigurationError("DATABASE_URL is required for credential management.");

  const connection = await connectDatabase(url);
  const credentials = new ApiCredentialsRepository(new DatabaseService(connection));
  try {
    if (input.operation === "issue") {
      const { token, id, scope, expiresAt } = await credentials.issue(input.days);
      console.error(
        `Credential ID: ${id}\nScope: ${scope}\nExpires at: ${expiresAt.toISOString()}`,
      );
      console.error("Store the credential securely. It is printed once.");
      process.stdout.write(token + "\n");
    } else {
      const result = await credentials.revoke(input.id);
      if (result === "unknown") {
        console.error("Credential ID not found.");
        process.exitCode = 1;
      } else {
        console.error(result === "revoked" ? "Credential revoked." : "Credential already revoked.");
      }
    }
  } finally {
    await connection.close();
  }
} catch (error) {
  console.error(
    error instanceof ConfigurationError || error instanceof DatabaseConnectionError
      ? error.message
      : "Credential operation failed. Check database access and apply the migrations first.",
  );
  process.exitCode = 1;
}
