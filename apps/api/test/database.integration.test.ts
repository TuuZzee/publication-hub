import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { requireTestDatabaseUrl } from "../src/database/config.ts";
import { connectDatabase } from "../src/database/connection.ts";
import { applyMigrations } from "../src/database/migrations.ts";
import { createIsolatedDatabase } from "./isolated-database.ts";

describe("PostgreSQL integration", () => {
  let database: Awaited<ReturnType<typeof createIsolatedDatabase>>;

  beforeAll(async () => {
    database = await createIsolatedDatabase();
  });

  afterAll(async () => {
    await database?.dispose();
  });

  it("connects to the isolated database and runs a Drizzle query", async () => {
    const { rows } = await database.db.execute<{ database: string; value: number }>(
      sql`SELECT current_database() AS database, 42 AS value`,
    );
    expect(rows).toEqual([{ database: database.name, value: 42 }]);
  });

  it("reports rejected PostgreSQL credentials without including the connection URL", async () => {
    const invalidUrl = requireTestDatabaseUrl();
    invalidUrl.password = "incorrect-password-for-smoke-test";

    await expect(connectDatabase(invalidUrl)).rejects.toThrow(
      /^Could not connect to PostgreSQL\. Check the configured URL and server readiness\.$/,
    );
  });

  it("serializes concurrent migrations on a fresh database and safely reapplies them", async () => {
    const before = await database.db.execute<{ journal: string | null }>(
      sql`SELECT to_regclass('drizzle.__drizzle_migrations')::text AS journal`,
    );
    expect(before.rows).toEqual([{ journal: null }]);

    const migrations = readMigrationFiles({
      migrationsFolder: fileURLToPath(new URL("../drizzle/", import.meta.url)),
    });
    expect(migrations.length).toBeGreaterThan(0);

    const journal = () =>
      database.db.execute<{ id: number; hash: string }>(
        sql`SELECT id, hash FROM drizzle.__drizzle_migrations ORDER BY id`,
      );
    await Promise.all([applyMigrations(database), applyMigrations(database)]);
    const applied = (await journal()).rows;
    expect(applied.map(({ hash }) => hash)).toEqual(migrations.map(({ hash }) => hash));

    await applyMigrations(database);
    expect((await journal()).rows).toEqual(applied);
  });
});
