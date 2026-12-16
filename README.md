# Publishing Hub

Publishing Hub is a Markdown publishing service with a public reader, a protected interface for one administrator, and a local MCP server for reading posts and creating drafts.

## Stack

Next.js and React, NestJS on Express, PostgreSQL and Drizzle, Zod contracts, pnpm and Turborepo, Vitest and Playwright.

## Quick start

Requires Node.js **26.14.0**, pnpm **12.26.0**, and Docker Compose. If needed, copy `.env.example` to `.env`, then set `SESSION_SECRET` to the output of the Node command before starting the apps.

```sh
test -e .env || cp .env.example .env
node -p "require('node:crypto').randomBytes(32).toString('base64url')"
pnpm install --frozen-lockfile
docker compose up -d --wait db
pnpm db:migrate
pnpm build
```

Run these in separate terminals. Open the web server’s `Local` URL, which follows `PUBLIC_BASE_URL` and defaults to `http://127.0.0.1:3000`.

```sh
pnpm --filter @publication-hub/api start
pnpm --filter @publication-hub/web dev
```

### Sample data and administrator

Optionally seed one sample published post and one draft. Use Bash to provision an administrator with a 15–128 character password.

```bash
pnpm db:seed
read -r -s -p 'Administrator password: ' admin_password
printf '\n'
printf '%s\n' "$admin_password" | pnpm admin:bootstrap --email admin@example.test --password-stdin
unset admin_password
```

Sign in at `/admin/login` on the web origin. To replace an existing local administrator and invalidate their sessions, run `pnpm admin:reset-local`.

## Try MCP in Codex

Use **Integrations** in the administrator menu to manage credentials and get client setup instructions. For the local Codex CLI flow, run this from the repo root after the quick start.

```sh
pnpm mcp:setup-local
```

Setup issues a 30-day draft key for the local Compose database and saves it to `~/.codex/publishing-hub.env` with mode `0600`. Save the printed credential ID for revocation. Later runs reuse a private file containing one unquoted `PH_MCP_API_KEY=phd_…` line. The API checks expiry and revocation on each draft request.

Paste the printed TOML into `~/.codex/config.toml`, replacing any existing Publishing Hub block and its `.env` subtable. Restart the Codex extension or open a new CLI session.

Call `list_posts` to check public reads. Then call `create_draft` with a title, Markdown body, and a fresh slug such as `mcp-local-check`. The draft should appear at `/admin/posts`, and its public URL should return 404.

If `create_draft` returns `INVALID_API_KEY` after a restart, issue a replacement at an unused path.

```sh
pnpm mcp:setup-local --credential-file "$HOME/.codex/publishing-hub-next.env"
```

Update the config, restart Codex, and verify a draft call before revoking the old key with `pnpm api-key:revoke --id "<credential-uuid>"`. Store key files outside the repo. [Development guide](docs/development.md#local-publishing-hub-mcp-server)

## Common checks

| Command                 | Purpose                                    |
| ----------------------- | ------------------------------------------ |
| `pnpm check`            | Formatting, lint, types, tests, and builds |
| `pnpm db:generate`      | Generate and review Drizzle migrations     |
| `pnpm test:integration` | API and database integration tests         |
| `pnpm test:e2e`         | Browser tests through the Next.js rewrite  |
| `pnpm audit:deps`       | Dependency advisory review                 |

Use the dedicated test database and build with Playwright’s API origin.

```sh
API_INTERNAL_ORIGIN=http://127.0.0.1:4100 pnpm check
docker compose up -d --wait db-test
pnpm db:migrate:test
pnpm test:integration
pnpm exec playwright install chromium
pnpm test:e2e
```

Set `ENABLE_API_DOCS=true` for Swagger UI at `/api/docs` and JSON at `/api/openapi.json`. After building, export the spec with `node apps/api/dist/openapi/main.js`.

## Documentation

- [Development guide](docs/development.md)
- [Railway deployment runbook](docs/deployment-railway.md)
- [Technical design](docs/technical-design.md)
- [Product requirements](docs/PRD.md)
- [Implementation plan](docs/implementation-plan.md)
- [Architecture decisions](docs/adr/)
