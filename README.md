# Publishing Hub (repository: `publication-hub`)

A small production-oriented publishing service built as an independent TypeScript monorepo. The MVP includes a public post reader, a single-admin publishing interface, and a local MCP server that reads published posts and creates drafts through the same NestJS API.

**Repository status:** Planning documentation only. The application has **not** been implemented. Start with `prompts/M0-PR01-codex.md` after creating the private GitHub repository and copying this package into the repository root.

## Selected architecture

- **Web:** Next.js App Router, React, Tailwind CSS 4, shadcn/ui; both public and admin interfaces in one app.
- **API:** NestJS with Express adapter, Zod contracts, standardized error codes.
- **Data and auth:** PostgreSQL, Drizzle ORM, PostgreSQL-backed browser cookie sessions; separate scoped MCP API credential.
- **MCP:** Local stdio process, official TypeScript MCP SDK; REST API consumer, never direct database access.
- **Workspace and quality:** Strict TypeScript, pnpm workspaces, Turborepo, Oxlint, Oxfmt, Vitest, Playwright, GitHub Actions.
- **UI localization:** Client-side English/Korean UI, browser detection and persisted manual override; no locale-based URL routing.
- **Deployment:** Local PostgreSQL via Docker Compose; Railway is the provisional hosted target.

## Documentation map

| File | Purpose |
| --- | --- |
| `docs/PRD.md` | MVP scope, actors, behavior and acceptance criteria |
| `docs/technical-design.md` | Application boundaries, API contracts, sessions, localization, security and operations |
| `docs/implementation-plan.md` | M0-M4 delivery milestones and proposed reviewable PRs |
| `docs/adr/` | Accepted architectural decisions |
| `prompts/M0-PR01-codex.md` | First Codex task: bootstrap M0's initial vertical slice |
| `AGENTS.md` | Repository-wide instructions for automated coding assistants |

## Getting started with implementation

1. Create a **private** GitHub repository named `publication-hub`.
2. Extract the ZIP **at the repository root**, preserving `docs/`, `prompts/`, and `AGENTS.md`.
3. Commit the planning baseline separately (for example, `docs: add initial architecture and delivery plan`).
4. Give Codex the contents of `prompts/M0-PR01-codex.md` while working in a feature branch.
5. Review the resulting changes and tests before merging. Continue with M0 PR-02 and PR-03 in `docs/implementation-plan.md`.

Keep versions **exactly pinned** once selected. Set `minimumReleaseAge: 4320` and `minimumReleaseAgeStrict: true` in `pnpm-workspace.yaml`; do not bypass the 72-hour package age rule. Do not commit passwords, keys, session secrets, production database URLs or real user data.

## Scope reminder

Out of MVP: multi-tenancy, approval workflows, scheduling, media uploads, comments, notifications, search, AI article generation, translations of post content, versions/rollback, public accounts, remote OAuth MCP, mobile/desktop clients, job queues and microservices. These are potential future features, not M0 tasks.

## References

- Existing portfolio's visual tokens: https://github.com/TuuZzee/portfolio/blob/main/src/styles/global.css
- pnpm release-age settings: https://pnpm.io/settings
- NestJS sessions: https://docs.nestjs.com/http/session
- Railway private networking: https://docs.railway.com/networking/private-networking
- MCP TypeScript SDK: https://github.com/modelcontextprotocol/typescript-sdk
