# Publishing Hub - MVP Implementation Plan

**Version:** 0.2  
**Updated:** 2026-12-23

**Status:** M0–M3 complete. [PR-14 deployment and acceptance](deployment-railway.md#verification-status) and [PR-15 release verification](release-security-review.md) are documented. Public release requires owner approval.

**Repository:** `publication-hub`  
**References:** `docs/PRD.md`, `docs/technical-design.md`, `docs/adr/`

## 1. Delivery principles

- Work on a private repository, reviewing focused branches and PRs against `main`. Make the project public only when the MVP has been reviewed for secrets, license and content rights.
- Deliver small vertical slices with tests and explicit exit criteria. Prefer clear architecture to feature breadth.
- Follow the [architecture decisions](adr/) and [dependency policy](technical-design.md#4-dependency-version-and-supply-chain-policy) throughout delivery.

- Avoid implementation schedules until work is estimated against actual changes. Completion criteria are more important than calendar dates.

## 2. Milestones

| Milestone | Scope | Exit gate |
| --- | --- | --- |
| **M0 Foundation** | Monorepo, selected tooling, quality/CI baseline, local PostgreSQL and integration spike | Clean clone runs; basic same-origin session/cookie and browser locale behavior proven |
| **M1 API** | Drizzle persistence, shared Zod/error contracts, admin sessions and content lifecycle | Integration tests prove authorization and publish/unpublish rules |
| **M2 Web** | Next.js public/admin pages, portfolio theme, client-side `en`/`ko` | Playwright proves complete admin workflow and language switching |
| **M3 MCP** | Restricted draft credential and three stdio tools | MCP-created draft is admin-visible and public-hidden; scoped access enforced |
| **M4 Release** | Railway deployment, CI/CD, security/docs/smoke checks | Reproducible live demo with deployment and recovery notes |

## 3. M0 - Foundation and integration risks

### PR-01: Workspace/toolchain bootstrap (complete)

**Deliver:**
- Pin compatible stable Node LTS + pnpm after confirming package release ages (>=72 hours).
- Root `pnpm-workspace.yaml` with strict 4320-minute dependency age rule, Turborepo task graph, strict TypeScript baseline and package scripts.
- Buildable bootstraps for `apps/web` (Next.js), `apps/api` (NestJS), `apps/mcp` (minimal TypeScript package) and `packages/contracts`.
- Oxfmt, Oxlint and `tsc` baseline, a real passing Vitest smoke test, frozen lockfile and a GitHub Actions PR check for initial tasks.
- Keep existing planning documents and AGENTS rules. Add no production database, user accounts, sessions, published pages or live MCP tools yet.

**Exit:** Pinned package manager installs with frozen lockfile, every workspace type-checks/builds, baseline test passes, CI equivalent runs locally. The repository can be bootstrapped from a clean checkout.

### PR-02: Local persistence and test harness (complete)

**Deliver:**
- Docker Compose PostgreSQL, `.env.example`, documented local commands and non-secret configurations.
- Drizzle wiring and migration tooling with an initial empty/trivial migration smoke run; test DB isolation.
- Vitest structure for API/unit tests; Playwright configuration and test app startup harness; GitHub Actions PostgreSQL service/container for relevant integration jobs.
- Root task orchestration and meaningful failure behavior for type/lint/test/build checks. Add audit/maintenance policy without bypassing age gating.

**Exit:** A fresh clone can start Postgres, run migrations, launch the web and API, and run local CI-equivalent tasks. No real passwords/keys are committed.

### PR-03: Architectural integration spike (complete)

**Deliver:**
- Exercise the existing NestJS `GET /api/health/live` through the rewrite and use a temporary test-only session route or harness to prove cookie behavior.
- Next.js same-origin rewrite `/api/:path*` -> NestJS `/api/:path*`, no `/v1` and no locale-routing proxy.
- Test actual request/response: cookie issuance, `Set-Cookie`, persisted follow-up request, logout/expiry response, SSR cookie forwarding.
- Test HTTP and production-like HTTPS/proxy header rules; reject an invalid-origin state mutation and check error envelope/request ID behavior.
- Client-only locale provider smoke: detect `ko-KR`, honor manual `en` override, fallback to `en`, preserve route and prevent hydration mismatch.
- Record any necessary change to proxy strategy in an ADR; remove temporary protected endpoints before release.

**Exit:** Cookie/rewrite/auth routing is proven with runnable tests, and locale switching does not alter URLs or affect `/api` requests.

### M0 gate

Clean clone + pinned tools + 72-hour policy + local DB + green CI smoke + same-origin cookie test + browser-only localization proof. **Do not defer failures of cookie/proxy integration into M2.**

## 4. M1 - NestJS API and authorization

### PR-04: Domain schema, shared contracts, and standardized errors (complete)

**Deliver:**
- Drizzle tables and migrations for `posts` and `admin_users`, with schema constraints and test seeding. Reuse the `user_sessions` migration from M0.
- Shared Zod schemas/types for post create/update/read/list/pagination and `ApiErrorCode`/`ApiErrorResponse`.
- Global NestJS exception filter that normalizes Zod errors, HTTP errors and unknown exceptions into `{error:{code,message,requestId}}` (+ safe `issues` for validation).
- English/Korean error-code message mapping in web i18n dictionaries (the complete UI can follow in M2).
- Generated API OpenAPI documentation, and contract tests demonstrating consistent response shape, stable codes and no raw error leakage.

**Exit:** Validation failures, duplicates and unknown failures are safe, traceable and structurally identical; migrations run on a fresh DB.

### PR-05: Public reads and publication domain logic (complete)

**Deliver:**
- `PostsRepository` and `PostsService` with all draft/published state rules.
- `GET /api/posts` and `GET /api/posts/:slug`; published-only filtering, pagination, sorting, normalized slugs, no-store response headers.
- Service methods for draft create/edit/delete and publish/unpublish transitions with atomic conditional updates.
- Unit/integration tests for draft isolation, state conflicts, duplicate slug and concurrency, publish/unpublish visibility.

**Exit:** Public API cannot leak drafts; state transition and query correctness are demonstrated by tests.

### PR-06: Session auth and protected admin API (complete)

**Deliver:**
- One-admin bootstrap CLI, Argon2id verification, reuse the PostgreSQL `express-session` store and migration from M0.
- Login/logout/session routes and authentication guards; secure cookie policy, session regeneration/expiry, rate limiting.
- Origin/Fetch Metadata/CSRF defense verified with real proxy behavior; never use JWT unless new ADR.
- Complete protected CRUD/publish/unpublish REST controllers, using existing PostsService and shared errors.
- Negative tests for unauthenticated access, logout invalidation, expired sessions, invalid CSRF, 403/404/409 behavior.

**Exit:** Browser session auth works end-to-end, and direct REST access cannot bypass protections.

### PR-07: API hardening and documentation (complete)

**Deliver:**
- Full API integration suite against fresh migrated PostgreSQL; OpenAPI/response contract checks.
- Request-correlated HTTP and database diagnostics, public liveness, API-loopback readiness, and opt-in local Swagger UI.
- Bounded per-socket login budgets, a global verification cap, and atomic seed publication.
- Input bounds, content security for Markdown downstream, stable response headers, deployment-ready config validation.

**Exit:** Backend MVP is operational independently of Next.js, with meaningful negative tests and a documented API.

### M1 gate

A new local admin can be provisioned securely; all post operations work by REST; direct unauthorized mutations and public draft queries fail; error codes and HTTP statuses are consistent. The M1 gate was satisfied in local verification. See the [deployment record](deployment-railway.md#verification-status) for hosted evidence.

## 5. M2 - Next.js public and admin interfaces

### PR-08: Theme, client i18n, and public reader (complete)

**Deliver:**
- Portfolio-derived semantic palette in Tailwind CSS 4; shadcn/ui baseline and theme selector (System/Light/Dark).
- Client-side `next-intl` provider with saved choice > browser preferred locale > English. No locale-prefixed routes or i18n proxy.
- Public `/` post list and `/posts/[slug]` detail with safe Markdown, loading/empty/error/not-found states and pagination.
- Translate UI controls and error codes in English/Korean; **do not** translate posts or change URLs when switching locale.
- No-store content data; unit/browser smoke tests for detection, manual preference, fallback, and hydration.

**Exit:** Public posts are readable in either UI language with stable URLs and both light/dark themes.

### PR-09: Protected admin workflow (complete)

**Deliver:**
- `/admin/login`, `/admin/posts`, `/admin/posts/new`, `/admin/posts/[id]`.
- Admin sign-in/out; list, create/edit/delete draft, publish/unpublish and published read-only view.
- Session-aware API client and explicit CSRF on mutations; clear UI handling of 401/403/404/409 errors.
- Accessible shadcn forms, dialogs, tables, feedback; no secret/session values in localStorage.
- Translate all admin UI text and error messages in `en`/`ko` without changing route.

**Exit:** One administrator completes the workflow through the web without direct API tooling.

### PR-10: Playwright and accessibility verification (complete)

**Deliver:**
- Full browser flow: login -> create draft -> publish -> public read -> unpublish -> verify not found -> logout.
- Anonymous admin denial, public draft denial, invalid form feedback, locale detection and override (including `ko-KR`).
- Verify language switch maintains current route; check lack of hydration errors, basic keyboard/focus accessibility, mobile viewport and light/dark presentation.
- Ensure tests use isolated database, deterministic data/teardown, documented local reproduction.

**Exit:** Browser tests pass in CI for both locales and critical negative/security cases.

### M2 gate

The local M2 gate covers the full reader and protected editor workflow in English and Korean, plus keyboard, responsive, accessibility, and session-security checks. GitHub Actions verified the M2 gate on PR-10. See the M4 deployment record for hosted results.

## 6. M3 - Local MCP integration

### PR-11: Scoped API credential and draft-only endpoint (complete)

**Deliver:**
- `api_credentials` schema/migration, secure one-time provisioning and revocation CLI.
- Token-hash comparison, scope/expiry/revocation checks, error-code mapping and redacted logs.
- `POST /api/integrations/drafts`, restricted to one scope, delegating to PostsService.createDraft.
- Integration tests demonstrating inability to reach admin endpoints or publish/unpublish, including after revocation.

**Exit:** Key can create drafts only; no administrator permissions are inherited.

### PR-12: MCP server, protocol tests and setup guide (complete)

**Deliver:**
- Stdio MCP server tools `list_posts`, `get_post`, `create_draft` with typed inputs.
- API-only REST client using configured base URL; diagnostics only on stderr, secrets never logged.
- Protocol handshake/tool invocation tests, success/error cases, credential missing/revoked handling.
- Document how to launch from a supported MCP client, including example **placeholders** for local settings.

**Exit:** An MCP-created draft shows in admin list and remains hidden publicly until the admin publishes it.

### PR-13: Administrator MCP integrations page (complete)

- Add `/admin/integrations/mcp` with credential listing and metadata, human-readable names, one-time key creation and display, and revocation.
- Add administrator-protected REST endpoints and an additive credential metadata migration. Persist a 30-attempt, 60-minute rate limit per draft credential in PostgreSQL.
- Reuse the local client setup guide for client-specific instructions. Verify English/Korean localization, keyboard accessibility, and credential management in Chromium.

**Local PR-13 evidence:** Workspace checks passed with 205 unit tests, 55 PostgreSQL integration tests, and 48 Chromium tests. The migration test upgrades a populated PR-12 database. Integration tests exercise the same credential across two API instances, and browser tests cover one-time reveal, copy, revocation, logout, and the English and Korean interface. The PR-13 local run excluded hosted CI and desktop-client launches.

### M3 gate

All three tools work locally, tool and API errors preserve meaningful codes, and scoped credentials cannot perform privileged browser actions. Administrators can issue, list, and revoke credentials through the localized and accessible integrations page and follow its instructions to connect a local client.

## 7. M4 - Railway deployment and showcase

### PR-14: Hosted services and deployment workflow (deployed)

**Deliver:**
- Deploy Next.js publicly and NestJS/PostgreSQL privately on Railway, using reviewed service port/environment configuration.
- Verify the same-origin rewrite, cookie/CSRF checks, duplicate Authorization rejection and ingress-wide limits under real HTTPS. Review migration rollout and secret handling.
- Document CI vs deployment separation, health monitoring, backups, rollback steps and cost review.
- Keep CI independent of deployment. Use the TypeScript Railway configuration and manually deploy a reviewed revision. [Deployment runbook](deployment-railway.md)

**Exit:** Hosted session roundtrip, admin workflow, public visibility and MCP REST access all pass smoke tests.

### PR-15: Release verification and documentation

**Deliver:**
- Clean-clone README, architecture diagram, API/OpenAPI link, admin bootstrap and MCP setup, database migration and release runbook.
- Final security review for secrets, source contents, permissions, licenses, dependency audit and public demo data.
- Portfolio summary, screenshots and demonstration flow. The owner manages the publication checklist separately.

[Engineering overview](portfolio-overview.md) · [Security review](release-security-review.md)

**Exit:** A reviewer can run or inspect the service independently and understand its design choices, tests and deployment.

### M4 gate

Production demo works; release/dependency checks pass; sensitive assets are not in source/history; user approves publication.

## 8. Requirements-to-evidence map

| PRD criterion | Main implementation/test stage |
| --- | --- |
| A1 Public draft isolation | M1 PR-05; M2 PR-10; M3 PR-12 |
| A2 Create/publish | M1 PR-05/06; M2 PR-09/10 |
| A3 Unpublish visibility | M1 PR-05; M2 PR-10; M4 smoke |
| A4 Auth and scoped access | M1 PR-06; M3 PR-11/12 |
| A5 Client-only bilingual UI | M0 PR-03; M2 PR-08/09/10 |
| A6 Shared safe localized errors | M0 contract seed; M1 PR-04; M2 PR-09; M3 PR-12 |
| A7 CI/local/hosted reproducibility | M0 PR-01/02; M4 PR-14/15 |
| A8 MCP draft | M3 PR-11/12; M4 demo |

## 9. Release verification

Run the [local setup](../README.md#quick-start), [test suite](development.md#tests) and [demonstration](portfolio-overview.md#local-demonstration). Check that a saved language overrides `ko-KR` without URL changes, Markdown renders safely, and signing out denies protected access. Verify machine credentials cannot edit, delete or publish. Exercise invalid input, conflicts and unexpected failures against the [error contract](technical-design.md#7-standardized-errors-a-first-class-contract) in both languages.

Review [hosted checks and recovery](deployment-railway.md#hosted-revalidation) and [publication risks](release-security-review.md#findings) before owner approval.

## 10. Deferred follow-up projects

Only after the MVP release: content translations, workflow approvals, scheduling and background jobs, file uploads, search, AI-generated content, multiple organizations, extra roles, remote MCP OAuth, a React Native client, or API versioning. The M5 proposal below addresses remote MCP with externally scheduled research. In-app generation and scheduling remain deferred.

## 11. Proposed post-MVP extension - M5

[ADR-011](adr/ADR-011-remote-mcp-and-editorial-automation.md) proposes replacing local stdio after a controlled migration. The [editorial policy](editorial/curiosity-bites/README.md) defines the first use case. Numbers after PR-18 are planning labels. Each exit requires evidence before the next slice begins.

| Iteration | Scope and exit |
| --- | --- |
| M5.0 / PR-18 | Review the proposed ADR, threat model, policy and gates. Owner selects the staging approach, provider evaluation and budget. Documentation only. |
| M5.1 / PR-19 | After decision approval, keep production MCP disabled and reject test authorization there. Document the approved transport and token exception in AGENTS.md and test setup in development guidance. Prove manual OAuth reads and draft creation, then run the separately approved, duplicate-protected scheduled fixture in isolation. Stop for owner review if neither eligible account succeeds unattended. |
| M5.2 / PR-20 | Add admin-controlled connections, independent contributor identities, consent-bound attribution and bilingual guidance. Test shared client IDs, surviving refresh families, immediate denial and secure relinking. Preserve existing clients. |
| M5.3 / PR-21 | Package immutable guidelines, implement authorized topic checks, provenance and transactional slot uniqueness. Test concurrent calls, uncertain outcomes and backward compatibility. |
| M5.4 / PR-22 | With separate approval, run the full production pilot across multiple scheduled runs. Verify approvals, refresh, reauthentication, usage and human review. Evaluate model behavior separately from server authorization. Record hosted regressions and a successful isolated PostgreSQL export/restore drill in the Railway runbook before regular editorial operation. |
| M5.5 / PR-23 | Only after the [cutover gates](adr/ADR-011-remote-mcp-and-editorial-automation.md#release-and-cutover-gates) pass, including a tested PostgreSQL restore and owner approval, retire stdio, dedicated setup scripts, host configuration and obsolete tests. Update AGENTS.md, README, development and portfolio instructions. Preserve shared logic, justified REST clients, credential transition and rollback guidance. |

If writes pause for approval, record the limitation and test the authorized workspace fallback without overlapping tasks. Retain stdio until unattended operation is proven and the owner approves retirement.
