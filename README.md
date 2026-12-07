# Publishing Hub

Publishing Hub is a TypeScript publishing service for a single administrator and anonymous readers. The repository slug is `publication-hub`. M0 PR-01 established the workspace. M0 PR-02 adds local PostgreSQL, explicit Drizzle migrations, and API, database, and browser smoke tests.

## Getting started

Use Node.js **26.14.0** and pnpm **12.26.0**, pinned in [`.nvmrc`](.nvmrc) and [`package.json`](package.json). With those versions active, install and validate the workspace.

```sh
pnpm install --frozen-lockfile
pnpm check
```

`pnpm check` runs `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build`. Run `pnpm format` to apply Oxfmt formatting.

## Run the apps

Start the web app at [localhost:3000](http://localhost:3000/).

```sh
pnpm --filter @publication-hub/web dev
```

In another terminal, build and start the API. Its liveness probe at [127.0.0.1:4000/api/health/live](http://127.0.0.1:4000/api/health/live) returns `{"status":"ok"}`.

```sh
pnpm --filter @publication-hub/api build
pnpm --filter @publication-hub/api start
```

The API defaults to `HOST=127.0.0.1` and `PORT=4000`. Set `HOST=0.0.0.0` for a container listener. If `DATABASE_URL` is set, the API checks the connection at startup and closes its pool on shutdown. With the URL unset, the liveness endpoint can run by itself. The MCP package currently has a build target.

## Local PostgreSQL and migrations

Use Docker with the Compose plugin. Copy [`.env.example`](.env.example) to `.env` for local development or export the variables in your shell. The defaults and credentials are for the two local container instances. Update the URL when changing a database port or password.

```sh
cp .env.example .env
docker compose up -d --wait db
pnpm db:migrate
```

The development database listens on `127.0.0.1:54329` by default and keeps its data in a named volume. Stop it with `docker compose stop db`. To discard the local development data and recreate the database, run `docker compose --profile test down --volumes`, then repeat the startup and migration commands. This reset also tears down the disposable test service.

`pnpm db:generate` generates migrations from [the API schema](apps/api/src/database/schema.ts). Review the SQL and migration metadata before committing them. The initial migration executes a trivial query to initialize and verify Drizzle's migration journal. PostgreSQL serializes migration runs against the same database. Repeating `pnpm db:migrate` is safe. Run migrations explicitly before starting an API that needs the updated schema.

## Tests

`pnpm test` runs workspace unit tests. Use `pnpm --filter @publication-hub/api test` for the API unit tests alone.

Run database tests on their own PostgreSQL service. The commands below assume the root `.env` is in place.

```sh
docker compose up -d --wait db-test
pnpm db:migrate:test
pnpm test:integration
docker compose stop db-test
```

The test service defaults to `127.0.0.1:54330` and stores its data in memory. Use the dedicated `publication_hub_test` database and role in `TEST_DATABASE_URL`. The harness refuses overlapping development configuration and creates a fresh database from PostgreSQL's `template0` for the integration suite. It drops that database after the suite. Keep the test service disposable.

The Chromium smoke tests start the production builds on loopback ports 3100 and 4100. They check the web homepage and the API liveness route directly. Run `pnpm build` first, or use the builds produced by `pnpm check`.

```sh
pnpm exec playwright install chromium
pnpm test:e2e
```

The PR workflow runs `pnpm check`, starts and migrates the Compose test database, runs integration tests, installs Chromium with `pnpm exec playwright install --with-deps chromium`, and runs the smoke tests.

## Dependency maintenance

Run `pnpm audit:deps` during dependency updates and regular maintenance. Review and track reported advisories. Prefer an exact, compatible patched version that meets the 72-hour release-age policy. Review the lockfile changes and run a frozen install and the relevant checks before merging.

The new direct pins are Drizzle ORM `0.45.4`, Drizzle Kit `0.31.11`, `pg` and `@types/pg` `8.23.1`, and Playwright `1.65.2`. The API uses the existing Vitest `5.1.2` pin. Compose uses [PostgreSQL 18.7 on Bookworm](https://hub.docker.com/_/postgres). Drizzle Kit loads TypeScript through `tsx`. The workspace removes its unused legacy loader dependency, which otherwise resolves an advisory-affected esbuild. Install scripts are allowed only for the two pinned esbuild versions in the graph. Recheck the override when upgrading Drizzle Kit. [Drizzle Kit loader change](https://github.com/drizzle-team/drizzle-orm/blob/main/changelogs/drizzle-kit/0.31.10.md)

## Selected architecture

- **Web** uses Next.js App Router, React and Tailwind CSS 4. The design calls for shadcn/ui and browser-side English/Korean localization on the same URLs.
- **API** uses NestJS with Express and owns business rules. Browser requests will use same-origin `/api/*` after the proxy integration. The shared Zod package defines the standard error envelope.
- **Data and auth** use PostgreSQL and Drizzle. Browser authentication will use PostgreSQL-backed cookie sessions. The local stdio MCP process will use the REST API with a separate draft-scoped credential.
- **Quality** uses strict TypeScript, pnpm workspaces, Turborepo, Oxlint, Oxfmt, Vitest, Playwright and GitHub Actions.
- **Deployment** is planned for Railway, with Docker Compose for local PostgreSQL.

## Documentation

| File                                               | Purpose                                                                      |
| -------------------------------------------------- | ---------------------------------------------------------------------------- |
| [PRD](docs/PRD.md)                                 | MVP scope, actors, behavior and acceptance criteria                          |
| [Technical design](docs/technical-design.md)       | Application boundaries, API contracts, sessions, localization and operations |
| [Implementation plan](docs/implementation-plan.md) | M0–M4 milestones and reviewable PRs                                          |
| [ADRs](docs/adr/)                                  | Accepted architectural decisions                                             |
| [AGENTS.md](AGENTS.md)                             | Repository-wide instructions for automated coding assistants                 |

M0 PR-03 will verify same-origin API routing, the session cookie round trip, and browser-only localization.
