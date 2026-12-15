import { chmod, lstat, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setupLocalMcp } from "../src/cli/setup-local-mcp.ts";
import { generateDraftToken } from "../src/integrations/draft-token.ts";

const { connectDatabase, close, issue, query, revoke } = vi.hoisted(() => ({
  connectDatabase: vi.fn(),
  close: vi.fn(),
  issue: vi.fn(),
  query: vi.fn(),
  revoke: vi.fn(),
}));

vi.mock("../src/database/connection.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/database/connection.ts")>()),
  connectDatabase,
}));
vi.mock("../src/integrations/api-credentials.repository.ts", () => ({
  ApiCredentialsRepository: class {
    issue = issue;
    revoke = revoke;
  },
}));

const credentialId = "1d209de3-3593-4b0a-980a-52df3d46ac59";
const token = generateDraftToken();
const secretMarker = "private-fixture-value";
const assignment = `PH_MCP_API_KEY=${token}`;
const env = {
  NODE_ENV: "development",
  PUBLIC_BASE_URL: "http://127.0.0.1:3921",
  DATABASE_URL: "postgresql://publication_hub:fixture@127.0.0.1:54329/publication_hub",
};

let directory: string;
let entrypoint: string;
let credentialFile: string;

beforeEach(async () => {
  vi.resetAllMocks();
  directory = await mkdtemp(join(tmpdir(), "ph-mcp-setup-"));
  entrypoint = join(directory, "main.js");
  credentialFile = join(directory, "codex", "publishing-hub.env");
  await writeFile(entrypoint, "");

  connectDatabase.mockResolvedValue({ pool: { query }, close });
  query.mockResolvedValue({ rows: [{ database: "publication_hub", role: "publication_hub" }] });
  issue.mockResolvedValue({ id: credentialId, token, expiresAt: new Date("2099-01-01T00:00:00Z") });
  revoke.mockResolvedValue("revoked");
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(directory, { recursive: true, force: true });
});

async function run(path = credentialFile) {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const result = {
      code: await setupLocalMcp(["--credential-file", path], env, entrypoint),
      stdout: log.mock.calls.map(([line]) => String(line)).join("\n"),
      stderr: error.mock.calls.map(([line]) => String(line)).join("\n"),
    };
    const output = result.stdout + result.stderr;
    expect(output.includes(token) || output.includes(secretMarker)).toBe(false);
    return result;
  } finally {
    log.mockRestore();
    error.mockRestore();
  }
}

it("issues once and creates a private file with one assignment and a reusable Codex configuration", async () => {
  const first = await run();
  expect(first.code).toBe(0);
  expect(first.stdout).toContain(`"--env-file=${credentialFile}"`);
  expect(first.stdout).toContain(JSON.stringify(entrypoint));
  expect(first.stdout).toContain(env.PUBLIC_BASE_URL);
  expect(first.stderr).toContain(credentialId);
  expect(first.stderr).toContain("2099-01-01T00:00:00.000Z");
  expect((await readFile(credentialFile, "utf8")) === assignment + "\n").toBe(true);
  expect((await lstat(credentialFile)).mode & 0o777).toBe(0o600);
  expect(await readdir(join(directory, "codex"))).toEqual(["publishing-hub.env"]);

  const second = await run();
  expect(second.code).toBe(0);
  expect(second.stdout).toBe(first.stdout);
  expect(second.stderr).toContain("Expiry and revocation are checked when the key is used");
  expect(second.stderr).toContain("--credential-file <new-absolute-path>");
  expect(connectDatabase).toHaveBeenCalledTimes(1);
  expect(issue).toHaveBeenCalledExactlyOnceWith(30);
  expect(close).toHaveBeenCalledTimes(1);
  expect(revoke).not.toHaveBeenCalled();
});

it("accepts a canonical assignment with no final newline", async () => {
  const path = join(directory, "existing.env");
  await writeFile(path, assignment, { mode: 0o600 });
  expect((await run(path)).code).toBe(0);
  expect(connectDatabase).not.toHaveBeenCalled();
});

it("refuses a symlink or an existing file with group or other permissions", async () => {
  const path = join(directory, "existing.env");
  const symlinkPath = join(directory, "alias.env");
  await writeFile(path, assignment + "\n", { mode: 0o600 });
  await symlink(path, symlinkPath);
  expect(await run(symlinkPath)).toMatchObject({
    code: 1,
    stdout: "",
    stderr: expect.stringContaining("symlink"),
  });
  await chmod(path, 0o640);
  expect(await run(path)).toMatchObject({
    code: 1,
    stdout: "",
    stderr: expect.stringContaining("mode 0600"),
  });
  expect((await lstat(symlinkPath)).isSymbolicLink()).toBe(true);
  expect(connectDatabase).not.toHaveBeenCalled();
});

it.each([
  ["empty file", ""],
  ["extra variable", `${assignment}\nNODE_OPTIONS=${secretMarker}\n`],
  ["duplicate key", `${assignment}\n${assignment}\n`],
  ["comment", `${assignment}\n# ${secretMarker}\n`],
  ["inline comment", `${assignment} # ${secretMarker}\n`],
  ["blank line", `${assignment}\n\n`],
  ["quoted value", `PH_MCP_API_KEY="${token}"\n`],
  ["export prefix", `export ${assignment}\n`],
  ["noncanonical token", `${assignment.slice(0, -1)}B\n`],
  ["short token", "PH_MCP_API_KEY=phd_short\n"],
  ["unexpected content", `${secretMarker.repeat(20)}\n`],
])(
  "rejects %s without overwriting the file or issuing a credential",
  async (_description, value) => {
    const path = join(directory, "existing.env");
    await writeFile(path, value, { mode: 0o600 });
    expect(await run(path)).toMatchObject({
      code: 1,
      stdout: "",
      stderr: expect.stringContaining("one canonical PH_MCP_API_KEY assignment"),
    });
    expect((await readFile(path, "utf8")) === value).toBe(true);
    expect(connectDatabase).not.toHaveBeenCalled();
  },
);

it("revokes the issued credential and removes staging if a concurrent setup wins", async () => {
  const concurrentAssignment = `PH_MCP_API_KEY=${generateDraftToken()}\n`;
  issue.mockImplementationOnce(async () => {
    await writeFile(credentialFile, concurrentAssignment, { flag: "wx", mode: 0o600 });
    return { id: credentialId, token, expiresAt: new Date("2099-01-01T00:00:00Z") };
  });

  const failure = await run();
  expect(failure).toMatchObject({
    code: 1,
    stdout: "",
    stderr: expect.stringContaining("Could not save the credential file"),
  });
  expect(failure.stderr.includes(concurrentAssignment)).toBe(false);
  expect((await readFile(credentialFile, "utf8")) === concurrentAssignment).toBe(true);
  expect(await readdir(join(directory, "codex"))).toEqual(["publishing-hub.env"]);
  expect(revoke).toHaveBeenCalledExactlyOnceWith(credentialId);
  expect(close).toHaveBeenCalledTimes(1);
});

it("closes the database and removes staging after an issuance error without exposing details", async () => {
  issue.mockRejectedValueOnce(new Error(`${secretMarker} ${token}`));
  expect(await run()).toMatchObject({
    code: 1,
    stdout: "",
    stderr: expect.stringContaining("Local MCP setup failed"),
  });
  expect(await readdir(join(directory, "codex"))).toEqual([]);
  expect(revoke).not.toHaveBeenCalled();
  expect(close).toHaveBeenCalledTimes(1);
});
