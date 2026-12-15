import { mkdir, mkdtemp, readFile, rm, writeFile, copyFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { expect, it } from "vitest";
import { applyMigrations } from "../src/database/migrations.ts";
import { adminUsers, apiCredentials, posts, userSessions } from "../src/database/schema.ts";
import { draftCreationScope } from "../src/integrations/draft-scope.ts";
import { createIsolatedDatabase } from "./isolated-database.ts";

it("upgrades a populated PR-12 database once and enforces credential invariants", async () => {
  const database = await createIsolatedDatabase();
  const folder = await mkdtemp(join(tmpdir(), "publication-hub-pr12-"));
  try {
    const source = new URL("../drizzle/", import.meta.url);
    const journal = JSON.parse(await readFile(new URL("meta/_journal.json", source), "utf8")) as {
      entries: { tag: string }[];
    };
    journal.entries = journal.entries.filter(({ tag }) => /^000[0-3]_/.test(tag));
    for (const { tag } of journal.entries) {
      await copyFile(new URL(tag + ".sql", source), join(folder, tag + ".sql"));
    }
    await mkdir(join(folder, "meta"));
    await writeFile(join(folder, "meta", "_journal.json"), JSON.stringify(journal));
    await migrate(database.db, { migrationsFolder: folder });

    const [admin] = await database.db
      .insert(adminUsers)
      .values({
        email: "prior-admin@example.test",
        passwordHash: "fixture-password-hash",
      })
      .returning();
    const [post] = await database.db
      .insert(posts)
      .values({
        title: "Existing draft",
        slug: "existing-draft",
        body: "Existing content",
      })
      .returning();
    const [session] = await database.db
      .insert(userSessions)
      .values({
        sid: "existing-fixture-session",
        sess: { admin: { id: admin.id } },
        expire: new Date("2099-01-02T00:00:00Z"),
      })
      .returning();

    const prior = await database.pool.query(
      "INSERT INTO api_credentials (key_hash, scope, created_at, expires_at, revoked_at) VALUES ($1, $2, '2020-01-01T00:00:00Z', '2020-02-01T00:00:00Z', '2020-01-15T00:00:00Z') RETURNING *",
      ["d".repeat(64), draftCreationScope],
    );

    for (let attempt = 0; attempt < 2; attempt++) await applyMigrations(database);
    expect(await database.db.select().from(adminUsers)).toEqual([admin]);
    expect(await database.db.select().from(posts)).toEqual([post]);
    expect(await database.db.select().from(userSessions)).toEqual([session]);
    const upgraded = await database.pool.query("SELECT * FROM api_credentials");
    expect(upgraded.rows).toEqual([
      {
        ...prior.rows[0],
        name: null,
        draft_attempts: 0,
        draft_window_started_at: null,
      },
    ]);
    const { rows } = await database.pool.query("SELECT id FROM drizzle.__drizzle_migrations");
    expect(rows).toHaveLength(journal.entries.length + 1);

    const row = {
      keyHash: "a".repeat(64),
      scope: draftCreationScope,
      createdAt: new Date("2030-01-01T00:00:00Z"),
      expiresAt: new Date("2030-01-02T00:00:00Z"),
    };
    await database.db.insert(apiCredentials).values(row);
    for (const [patch, constraint] of [
      [{}, "api_credentials_key_hash_unique"],
      [{ keyHash: "malformed" }, "api_credentials_key_hash_format"],
      [{ keyHash: "b".repeat(64), scope: "administrator" }, "api_credentials_scope"],
      [{ keyHash: "b".repeat(64), expiresAt: row.createdAt }, "api_credentials_expiration"],
      [
        { keyHash: "b".repeat(64), revokedAt: new Date("2029-12-31T00:00:00Z") },
        "api_credentials_revocation",
      ],
    ] as const) {
      await expect(
        database.db.insert(apiCredentials).values({ ...row, ...patch }),
      ).rejects.toHaveProperty("cause.constraint", constraint);
    }
  } finally {
    try {
      await database.dispose();
    } finally {
      await rm(folder, { force: true, recursive: true });
    }
  }
});
