# Publishing Hub

[Read the live demo](https://web-production-6afe6e31.up.railway.app) · [Engineering overview and screenshots](docs/portfolio-overview.md) · [Architecture](docs/technical-design.md#2-topology-and-request-paths)

Publishing Hub is a small, single-administrator Markdown publishing platform. It demonstrates how to maintain a full-stack TypeScript application with a deliberately narrow editorial workflow. Anyone can read published articles. Administrator access to the live demo requires private credentials and is unavailable to reviewers.

- Draft, preview, publish and unpublish articles through the protected editor. A local MCP client can submit drafts for human review.
- Switch between English and Korean or choose light, dark or system appearance. Articles retain their original language.
- Railway runs a public Next.js and React Web service, a private NestJS/Express REST API and private PostgreSQL. The API owns access checks and Drizzle transactions. Shared Zod schemas validate data across the workspace.
- PostgreSQL-backed sessions, origin and CSRF checks protect browser writes. Machine credentials have a separate draft-only scope. Request limits are shared per process and the demo database has no configured backup. [Railway operations](docs/deployment-railway.md)

## Quick start

Requires Node.js **26.14.0**, pnpm **12.26.0**, and Docker Compose. From the repository root, prepare the local environment. Save the generated value as `SESSION_SECRET` in `.env`. Keep an existing secret if already configured.

```sh
test -e .env || cp .env.example .env
node -p "require('node:crypto').randomBytes(32).toString('base64url')"
```

Install dependencies, start PostgreSQL and build the workspace.

```sh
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

## REST API and local MCP

After building, export OpenAPI with `node apps/api/dist/openapi/main.js > /tmp/publication-hub-openapi.json`. For local Swagger UI and JSON, set `ENABLE_API_DOCS=true` and restart API. Visit `/api/docs` or `/api/openapi.json` through Web. Production disables both routes.

### Try MCP in Codex

Run `pnpm mcp:setup-local` against local Compose. Save the printed credential ID, copy the generated TOML into your private Codex configuration and restart the client. Keep the credential file outside the repository. Setup can reuse a private file even when the key has expired or been revoked.

Try `list_posts` and `get_post`, then `create_draft` with a fresh slug, title and Markdown body. Verify the result in `/admin/posts`. Manage credentials under **Integrations**. [Client configuration and key replacement](docs/development.md#local-publishing-hub-mcp-server)

## Verification

`pnpm check` runs formatting, lint, type checking, Vitest, deployment tests and builds through pnpm and Turborepo. Build with the test API origin before running Playwright. Use the dedicated disposable PostgreSQL service.

```sh
API_INTERNAL_ORIGIN=http://127.0.0.1:4100 pnpm check
docker compose up -d --wait db-test
pnpm db:migrate:test
pnpm test:integration
pnpm exec playwright install chromium
pnpm test:e2e
pnpm audit:deps
```

## Documentation

- [Release security review](docs/release-security-review.md)
- [Development guide](docs/development.md)
- [Railway deployment runbook](docs/deployment-railway.md)
- [Technical design](docs/technical-design.md)
- [Product requirements](docs/PRD.md)
- [Implementation plan](docs/implementation-plan.md)
- [Architecture decisions](docs/adr/)

## License

Publishing Hub is available under the [MIT License](LICENSE).
