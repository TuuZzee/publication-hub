import { spawn } from "node:child_process";
import { once } from "node:events";
import { verify } from "@node-rs/argon2";
import { afterAll, beforeAll, expect, it } from "vitest";
import { applyMigrations } from "../src/database/migrations.ts";
import { adminUsers } from "../src/database/schema.ts";
import { createIsolatedDatabase } from "./isolated-database.ts";

let database: Awaited<ReturnType<typeof createIsolatedDatabase>>;
beforeAll(async () => {
  database = await createIsolatedDatabase();
  await applyMigrations(database);
});
afterAll(async () => {
  await database?.dispose();
});

async function bootstrap(email: string, password: string, enabled = true) {
  const child = spawn(
    process.execPath,
    ["dist/cli/admin-bootstrap.js", "--email", email, ...(enabled ? ["--password-stdin"] : [])],
    {
      env: { ...process.env, DATABASE_URL: database.url.href },
      stdio: ["pipe", "pipe", "pipe"],
    },
  );
  let output = "";
  child.stdout.setEncoding("utf8").on("data", (data: string) => {
    output += data;
  });
  child.stderr.setEncoding("utf8").on("data", (data: string) => {
    output += data;
  });
  child.stdin.end(password + "\n");
  const [code] = await once(child, "close");
  expect(output.includes(password)).toBe(false);
  return { code, output };
}

it("rejects invalid arguments, email and weak password on the isolated database", async () => {
  expect(await bootstrap("admin@example.test", "private fixture phrase", false)).toMatchObject({
    code: 1,
    output: expect.stringContaining("--password-stdin"),
  });
  expect(await bootstrap("invalid-email", "private fixture phrase")).toMatchObject({
    code: 1,
    output: expect.stringContaining("valid administrator email"),
  });
  expect(await bootstrap("admin@example.test", "weak")).toMatchObject({
    code: 1,
    output: expect.stringContaining("15 to 128"),
  });
  expect(await database.db.select().from(adminUsers)).toEqual([]);
});

it("normalizes email, stores an Argon2id hash and serializes competing CLI processes", async () => {
  const passwords = ["fixture phrase for first admin", "different fixture phrase for second admin"];
  const emails = ["first@example.test", "second@example.test"];
  const results = await Promise.all([
    bootstrap(" First@EXAMPLE.TEST ", passwords[0]),
    bootstrap("Second@Example.Test", passwords[1]),
  ]);
  expect(results.map(({ code }) => code).sort()).toEqual([0, 1]);
  const [admin] = await database.db.select().from(adminUsers);
  expect(await database.db.select().from(adminUsers)).toHaveLength(1);
  const winner = results.findIndex(({ code }) => code === 0);
  expect(admin.email).toBe(emails[winner]);
  expect(admin.passwordHash).toMatch(/^\$argon2id\$/);
  expect(admin.passwordHash).not.toBe(passwords[winner]);
  expect(await verify(admin.passwordHash, passwords[winner])).toBe(true);
  expect(await bootstrap("another@example.test", "distinct fixture password")).toMatchObject({
    code: 1,
    output: expect.stringContaining("already exists"),
  });
});
