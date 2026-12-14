import { mkdir, mkdtemp, readFile, rm, writeFile, copyFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { desc, eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, expect, it } from "vitest";
import { applyMigrations } from "../src/database/migrations.ts";
import { adminUsers, posts, userSessions } from "../src/database/schema.ts";
import { createIsolatedDatabase } from "./isolated-database.ts";

const draft = { slug: "first-post", title: "First post", body: "# A draft" };
const administrator = { email: "admin@example.test", passwordHash: "fixture-hash" };
let database: Awaited<ReturnType<typeof createIsolatedDatabase>>;

beforeAll(async () => {
  database = await createIsolatedDatabase();
  await applyMigrations(database);
});

afterAll(async () => {
  await database?.dispose();
});

it("generates record IDs and timestamps, defaults posts to drafts and allows nullable summaries", async () => {
  const [post] = await database.db.insert(posts).values(draft).returning();
  const [admin] = await database.db.insert(adminUsers).values(administrator).returning();
  expect(post).toMatchObject({ ...draft, status: "draft", summary: null, publishedAt: null });
  expect(admin).toMatchObject(administrator);
  for (const record of [post, admin]) {
    expect(record.id).toMatch(/^[a-f0-9-]{36}$/);
    expect(record.createdAt).toBeInstanceOf(Date);
    expect(record.updatedAt).toEqual(record.createdAt);
  }
});

it("enforces uniqueness, slug format, normalized email and non-null required fields", async () => {
  await database.db.insert(posts).values({ ...draft, slug: "unique-post" });
  await database.db.insert(adminUsers).values({ ...administrator, email: "unique@example.test" });
  await expect(
    database.db.insert(posts).values({ ...draft, slug: "unique-post" }),
  ).rejects.toMatchObject({
    cause: { code: "23505", constraint: "posts_slug_unique" },
  });
  await expect(
    database.db.insert(posts).values({ ...draft, slug: "Invalid_slug" }),
  ).rejects.toMatchObject({
    cause: { code: "23514", constraint: "posts_slug_format" },
  });
  await expect(
    database.db.insert(adminUsers).values({ ...administrator, email: "unique@example.test" }),
  ).rejects.toMatchObject({
    cause: { code: "23505", constraint: "admin_users_email_unique" },
  });
  await expect(
    database.db.insert(adminUsers).values({ ...administrator, email: "Upper@example.test" }),
  ).rejects.toMatchObject({
    cause: { code: "23514", constraint: "admin_users_email_normalized" },
  });
  await expect(
    database.pool.query("INSERT INTO posts (slug, title, body) VALUES ($1, NULL, $2)", [
      "null-title",
      "Body",
    ]),
  ).rejects.toMatchObject({ code: "23502", column: "title" });
  await expect(
    database.pool.query("INSERT INTO admin_users (email, password_hash) VALUES ($1, NULL)", [
      "null-hash@example.test",
    ]),
  ).rejects.toMatchObject({ code: "23502", column: "password_hash" });
});

it("enforces publication timestamp consistency and defines the partial ordering index", async () => {
  const publishedAt = new Date("2026-12-08T00:00:00.000Z");
  await expect(
    database.db.insert(posts).values({ ...draft, slug: "missing-date", status: "published" }),
  ).rejects.toMatchObject({
    cause: { code: "23514", constraint: "posts_publication_state" },
  });
  await expect(
    database.db.insert(posts).values({ ...draft, slug: "draft-with-date", publishedAt }),
  ).rejects.toMatchObject({
    cause: { code: "23514", constraint: "posts_publication_state" },
  });
  await expect(
    database.pool.query(
      "INSERT INTO posts (title, slug, body, status) VALUES ($1, $2, $3, 'scheduled')",
      [draft.title, "invalid-state", draft.body],
    ),
  ).rejects.toMatchObject({ code: "22P02" });

  const [first, second] = await database.db
    .insert(posts)
    .values([
      {
        ...draft,
        id: "00000000-0000-4000-8000-000000000001",
        slug: "published-first",
        status: "published",
        publishedAt,
      },
      {
        ...draft,
        id: "00000000-0000-4000-8000-000000000002",
        slug: "published-second",
        status: "published",
        publishedAt,
      },
    ])
    .returning();
  const results = await database.db
    .select({ id: posts.id })
    .from(posts)
    .where(eq(posts.status, "published"))
    .orderBy(desc(posts.publishedAt), desc(posts.id));
  expect(results.map(({ id }) => id)).toEqual([second.id, first.id]);
  const { rows } = await database.db.execute<{ definition: string }>(
    sql`SELECT pg_get_indexdef('posts_published_order_idx'::regclass) AS definition`,
  );
  expect(rows[0]?.definition).toMatch(
    /USING btree \(published_at DESC, id DESC\) WHERE .*published/,
  );
});

it("upgrades the M0 migrations while preserving a stored session and the existing journal entries", async () => {
  const m0 = await createIsolatedDatabase();
  const folder = await mkdtemp(join(tmpdir(), "publication-hub-m0-"));
  try {
    const migrations = new URL("../drizzle/", import.meta.url);
    const journal = JSON.parse(
      await readFile(new URL("meta/_journal.json", migrations), "utf8"),
    ) as {
      entries: { tag: string }[];
    };
    const entries = journal.entries.slice(0, 2);
    expect(entries.map(({ tag }) => tag)).toEqual(["0000_migration_smoke", "0001_session_store"]);
    await mkdir(join(folder, "meta"));
    await writeFile(join(folder, "meta/_journal.json"), JSON.stringify({ ...journal, entries }));
    for (const { tag } of entries)
      await copyFile(new URL(`${tag}.sql`, migrations), join(folder, `${tag}.sql`));
    await migrate(m0.db, { migrationsFolder: folder });
    const session = {
      sid: "m0-fixture",
      sess: { fixture: { marker: "created" } },
      expire: new Date("2099-01-01T00:00:00.000Z"),
    };
    await m0.db.insert(userSessions).values(session);
    const before = await m0.pool.query("SELECT hash FROM drizzle.__drizzle_migrations ORDER BY id");
    await applyMigrations(m0);
    await applyMigrations(m0);
    const after = await m0.pool.query("SELECT hash FROM drizzle.__drizzle_migrations ORDER BY id");
    expect(after.rows).toHaveLength(journal.entries.length);
    expect(after.rows.slice(0, 2)).toEqual(before.rows);
    expect(await m0.db.select().from(userSessions)).toEqual([session]);
    expect(await m0.db.select().from(posts)).toEqual([]);
    expect(await m0.db.select().from(adminUsers)).toEqual([]);
  } finally {
    await Promise.all([m0.dispose(), rm(folder, { recursive: true, force: true })]);
  }
});
