import { createApi } from "./bootstrap.ts";
import { AdminRepository } from "./auth/admin.repository.ts";
import { provisionAdmin } from "./auth/provision-admin.ts";
import { ConfigurationError, readListenConfig } from "./config.ts";
import { DatabaseService } from "./database/database.module.ts";
import { applyMigrations } from "./database/migrations.ts";
import { apiCredentials } from "./database/schema.ts";
import { createIsolatedDatabase } from "./database/test-database.ts";
import { draftCreationScope } from "./integrations/draft-scope.ts";
import { prepareReaderFixture } from "./session/reader-fixture.ts";
import { SessionFixtureController } from "./session/fixture.controller.ts";

async function startFixture() {
  const { host, port } = readListenConfig();
  if (process.env.NODE_ENV !== "test" || host !== "127.0.0.1") {
    throw new ConfigurationError(
      "The session fixture requires NODE_ENV=test and a loopback listener.",
    );
  }
  const database = await createIsolatedDatabase();
  let app: Awaited<ReturnType<typeof createApi>> | undefined;
  let closing = false;

  // Shut down the API's pool before dropping the disposable database.
  async function close() {
    if (closing) return;
    closing = true;
    try {
      await app?.close();
    } finally {
      await database.dispose();
    }
  }

  try {
    await applyMigrations(database);
    const db = new DatabaseService(database);
    if (process.env.PH_E2E_READER_FIXTURE === "1") {
      await prepareReaderFixture(database.db);
      const now = Date.now();
      const expiresAt = new Date(now + 60 * 60 * 1000);
      const hashes = [process.env.PH_E2E_DRAFT_HASH, process.env.PH_E2E_MCP_HASH];
      const active = hashes.flatMap((keyHash) =>
        keyHash ? [{ keyHash, scope: draftCreationScope, expiresAt }] : [],
      );
      if (active.length) await database.db.insert(apiCredentials).values(active);
      const expiredHash = process.env.PH_E2E_EXPIRED_MCP_HASH;
      if (expiredHash) {
        await database.db.insert(apiCredentials).values({
          keyHash: expiredHash,
          scope: draftCreationScope,
          createdAt: new Date(now - 120_000),
          expiresAt: new Date(now - 60_000),
        });
      }
    }
    const { PH_E2E_ADMIN_EMAIL, PH_E2E_ADMIN_PASSWORD } = process.env;
    if (PH_E2E_ADMIN_EMAIL && PH_E2E_ADMIN_PASSWORD) {
      await provisionAdmin(new AdminRepository(db), PH_E2E_ADMIN_EMAIL, PH_E2E_ADMIN_PASSWORD);
    }
    app = await createApi(database.url, process.env, SessionFixtureController);
    await app.listen(port, host);
    for (const signal of ["SIGINT", "SIGTERM"] as const) {
      process.once(signal, () => {
        void close().catch(() => {
          console.error("Could not clean up the isolated API fixture.");
          process.exitCode = 1;
        });
      });
    }
  } catch (error) {
    await close();
    throw error;
  }
}

try {
  await startFixture();
} catch (error) {
  console.error(
    error instanceof ConfigurationError
      ? error.message
      : "Could not start the isolated API fixture.",
  );
  process.exitCode = 1;
}
