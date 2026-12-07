# Publishing Hub

Publishing Hub is a TypeScript publishing service for a single administrator and anonymous readers. The repository slug is `publication-hub`. The M0 PR-01 workspace provides a bootable Next.js page, a NestJS liveness endpoint, a TypeScript MCP scaffold, and shared Zod error contracts.

## Getting started

Use Node.js **26.14.0** and pnpm **12.26.0**, pinned in [`.nvmrc`](.nvmrc) and [`package.json`](package.json). With those versions active, install and validate the workspace.

```sh
pnpm install --frozen-lockfile
pnpm check
```

`pnpm check` runs `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build`. Run `pnpm format` to apply Oxfmt formatting.

Start the web app at [localhost:3000](http://localhost:3000/).

```sh
pnpm --filter @publication-hub/web dev
```

In another terminal, build and start the API. Its liveness probe at [127.0.0.1:4000/api/health/live](http://127.0.0.1:4000/api/health/live) returns `{"status":"ok"}`.

```sh
pnpm --filter @publication-hub/api build
pnpm --filter @publication-hub/api start
```

This scaffold runs without environment variables or a database. The MCP package currently has a build target.

## Selected architecture

- **Web** uses Next.js App Router, React and Tailwind CSS 4. The design calls for shadcn/ui and browser-side English/Korean localization on the same URLs.
- **API** uses NestJS with Express and owns business rules. Browser requests will use same-origin `/api/*` after the proxy integration. The shared Zod package defines the standard error envelope.
- **Data and auth** will use PostgreSQL, Drizzle and PostgreSQL-backed cookie sessions. The local stdio MCP process will use the REST API with a separate draft-scoped credential.
- **Quality** uses strict TypeScript, pnpm workspaces, Turborepo, Oxlint, Oxfmt, Vitest and GitHub Actions. Playwright arrives with the local test harness.
- **Deployment** is planned for Railway, with Docker Compose for local PostgreSQL.

## Documentation

| File                                               | Purpose                                                                      |
| -------------------------------------------------- | ---------------------------------------------------------------------------- |
| [PRD](docs/PRD.md)                                 | MVP scope, actors, behavior and acceptance criteria                          |
| [Technical design](docs/technical-design.md)       | Application boundaries, API contracts, sessions, localization and operations |
| [Implementation plan](docs/implementation-plan.md) | M0–M4 milestones and reviewable PRs                                          |
| [ADRs](docs/adr/)                                  | Accepted architectural decisions                                             |
| [AGENTS.md](AGENTS.md)                             | Repository-wide instructions for automated coding assistants                 |

The next slice, M0 PR-02, adds local PostgreSQL, a Drizzle migration smoke test, and the Vitest and Playwright integration harness.
