# Publishing Hub

[Read the live demo](https://web-production-6afe6e31.up.railway.app) · [Engineering overview and screenshots](docs/portfolio-overview.md)

Publishing Hub lets one administrator draft, preview, publish and unpublish Markdown articles. Anyone can read published posts and switch between English and Korean or light, dark and system themes. The live demo’s administrator account is private.

The TypeScript workspace pairs Next.js and React with a NestJS/Express REST API, PostgreSQL, Drizzle and shared Zod contracts. A local MCP server can submit drafts for human review. [Architecture and access controls](docs/technical-design.md#2-topology-and-request-paths)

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

### Explore the app

Run `pnpm db:seed` for a fictional article and a draft. [Create a local administrator](docs/development.md#administrator-api-and-local-data) to try the editor at `/admin/login`.

- [Export OpenAPI or enable local Swagger UI](docs/development.md#api-contracts-and-openapi). Production disables the documentation routes.
- [Connect Codex](docs/development.md#codex) with `pnpm mcp:setup-local`. Try `list_posts`, `get_post` and `create_draft`.

## Verification

Run `pnpm check` for formatting, lint, types, tests and builds. The [full verification sequence](docs/development.md#tests) includes the Playwright build origin, disposable PostgreSQL, Chromium and dependency audit.

## Documentation

- [Release security review](docs/release-security-review.md)
- [Development guide](docs/development.md)
- [Railway deployment runbook](docs/deployment-railway.md)
- [Product requirements](docs/PRD.md)
- [Implementation plan](docs/implementation-plan.md)
- [Architecture decisions](docs/adr/)

## License

Publishing Hub is available under the [MIT License](LICENSE).
