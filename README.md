# Publishing Hub

Publishing Hub is a Markdown publishing service for one administrator and public readers. The M1 backend covers published REST reads, PostgreSQL-backed administrator sessions, the protected post lifecycle API, and operational diagnostics. The public reader and protected administrator workflow are available in M2.

## Stack

Next.js and React, NestJS on Express, PostgreSQL and Drizzle, Zod contracts, pnpm and Turborepo, Vitest and Playwright.

## Quick start

Use Node.js **26.14.0**, pnpm **12.26.0**, and Docker Compose. Copy the example environment file and set `SESSION_SECRET` in the ignored `.env` using the generated value.

```sh
cp .env.example .env
node -p "require('node:crypto').randomBytes(32).toString('base64url')"
pnpm install --frozen-lockfile
docker compose up -d --wait db
pnpm db:migrate
pnpm build
```

Start the API and web app in separate terminals. Open the `Local` URL printed by the web dev server. It uses `PUBLIC_BASE_URL` from the root `.env` and defaults to `http://127.0.0.1:3000`.

```sh
pnpm --filter @publication-hub/api start
pnpm --filter @publication-hub/web dev
```

### Sample data and administrator

Run the seed explicitly to add one fictional published post and one draft. Provision your own administrator separately. This example uses Bash to read the password without echo and pipe it to the CLI.

```bash
pnpm db:seed
read -r -s -p 'Administrator password: ' admin_password
printf '\n'
printf '%s\n' "$admin_password" | pnpm admin:bootstrap --email admin@example.test --password-stdin
unset admin_password
```

The CLI requires a 15–128 character password and preserves existing accounts by default. Run `pnpm admin:reset-local` to replace the local administrator interactively. The command builds the CLI, asks you to confirm the replacement, and prompts for the new password twice without echoing it. The replacement invalidates existing administrator sessions. Sign in at [127.0.0.1:3000/admin/login](http://127.0.0.1:3000/admin/login) to manage posts.

## Try MCP in Codex

Complete the quick start, then run this from the repository root.

```sh
pnpm mcp:setup-local
```

On first run, the command issues a 30-day draft credential for the local Compose database and saves it in `~/.codex/publishing-hub.env` with mode `0600`. Save the credential ID displayed in the terminal for revocation. Later runs reuse that file. The command prints a TOML block with the local web origin and absolute paths.

Add the printed block to `~/.codex/config.toml` or replace the existing `[mcp_servers.publishing-hub]` block and its `.env` subtable. Restart the Codex extension in VS Code or start a new Codex CLI session. The MCP process loads the key from the private file, so VS Code can be launched normally.

Ask Codex to use the configured Publishing Hub tools directly.

- Run `list_posts` to verify public reads.
- Call `create_draft` with title `MCP local check`, slug `mcp-local-check`, and body `# Hello from MCP`. Use a fresh slug on a repeat test.
- Confirm the draft appears at `/admin/posts`. Its public post URL should return 404.

If you want to rotate an expired or revoked key, run the setup command with a new private file.

```sh
pnpm mcp:setup-local --credential-file "$HOME/.codex/publishing-hub-next.env"
```

Replace the config block with the new output, restart Codex, and verify a draft call. Revoke the old credential with `pnpm api-key:revoke --id "<credential-uuid>"`. Keep the credential files outside the repository. [Development guide](docs/development.md#local-publishing-hub-mcp-server)

## Common checks

| Command                 | Purpose                                         |
| ----------------------- | ----------------------------------------------- |
| `pnpm check`            | Formatting, lint, types, unit tests, and builds |
| `pnpm db:generate`      | Generate and review Drizzle migrations          |
| `pnpm test:integration` | API and database integration tests              |
| `pnpm test:e2e`         | Browser tests through the Next.js rewrite       |
| `pnpm audit:deps`       | Dependency advisory review                      |

Run the integration and browser checks against the dedicated test database. Build with the test API origin so the rewrite matches Playwright.

```sh
API_INTERNAL_ORIGIN=http://127.0.0.1:4100 pnpm check
docker compose up -d --wait db-test
pnpm db:migrate:test
pnpm test:integration
pnpm exec playwright install chromium
pnpm test:e2e
```

Set `ENABLE_API_DOCS=true` locally to browse Swagger UI at `/api/docs` and OpenAPI JSON at `/api/openapi.json`. Export the same spec after a build with `node apps/api/dist/openapi/main.js`.

## Documentation

- [Development guide](docs/development.md)
- [Technical design](docs/technical-design.md)
- [Product requirements](docs/PRD.md)
- [Implementation plan](docs/implementation-plan.md)
- [Architecture decisions](docs/adr/)
