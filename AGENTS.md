# AGENTS.md - Publishing Hub

Read `docs/PRD.md`, `docs/technical-design.md`, `docs/implementation-plan.md`, and relevant `docs/adr/` before changing architecture. The repository slug is `publication-hub`; the product name is Publishing Hub.

## Engineering rules

- Implement only the assigned milestone/PR. Prefer focused, reviewable changes and avoid speculative infrastructure or features.
- Preserve the selected core stack: strict TypeScript, Next.js, React, NestJS, PostgreSQL, Drizzle, pnpm + Turborepo, Oxc, Vitest, Playwright and local stdio MCP.
- Pin Node, pnpm and dependencies to documented stable versions after checking compatibility and registry publication dates.
- Enforce package age >=72 hours, including transitive dependencies. Set `minimumReleaseAge: 4320`, `minimumReleaseAgeStrict: true`, and `trustLockfile: false`; never silently add age-exclusion entries or bypass frozen lockfile checks.
- Use shared runtime contracts and stable error codes. Do not expose raw exception strings, SQL errors, stack traces, session IDs, or credentials to API callers.
- Browser requests use `/api/*` on the same origin; there is no `/v1` prefix. Only NestJS enforces business rules and permissions.
- Localization is browser-side only for English and Korean; no `[locale]` route segments, locale prefixes or Next.js i18n rewrites. Post content itself is not translated.
- Admin authentication uses secure server-side PostgreSQL cookie sessions; local stdio uses a separate scoped draft key. ADR-011 permits external WorkOS access JWTs only for the isolated PR-19 Streamable HTTP probe. Keep remote MCP unavailable in production. Never use bearer tokens for admin sessions or enable test bindings on ordinary servers.
- The UI should reuse the portfolio's visual tokens, not import runtime assets or source files from that repository.
- Do not create or mutate remote repositories, push branches, configure Railway, or publish anything without explicit direction.
- Do not commit real `.env` files, API keys, account passwords, logs with sensitive fields, or production datasets.
- Follow package testing conventions and run the relevant checks before claiming a PR is complete. State what was not verified.

## Delivery

Before coding: summarize intended changes and current branch status. After coding: summarize files changed, commands run with results, known risks, and the next proposed PR. Do not claim tests passed unless executed.
