# Publishing Hub - Product Requirements Document

**Version:** 0.2 (accepted MVP baseline)  
**Updated:** 2026-12-07  
**Repository:** `publication-hub` (planned private repository, to be made public after release)  
**Status:** Product scope and technical constraints agreed. M0 is complete. M1 PR-05 completed public reads and the post lifecycle. M1 PR-06 completed administrator authentication and protected post endpoints. PR-07 hardens the backend for M2.

## 1. Overview

Publishing Hub is a deliberately small publishing platform for a single administrator and anonymous readers. An administrator writes Markdown announcements, saves drafts, publishes and unpublishes them. Readers view published posts. A local MCP server provides another way to read published posts or create an unpublished draft through the same REST API.

The primary purpose is to showcase maintainable full-stack TypeScript architecture and engineering practices. It is **not** intended to be a feature-complete CMS.

## 2. Goals and non-goals

### Goals

1. A working public reader, protected admin interface, dedicated API, and persistent database.
2. A clean monorepo with reusable API contracts and independently testable applications.
3. Consistent safe API errors with stable error codes that web and MCP clients can interpret.
4. Client-side English/Korean interface localization without localized routes or translated articles.
5. Automated tests, CI checks, reproducible local development and a documented Railway deployment.
6. A limited MCP integration that never bypasses API authorization or domain rules.

### Non-goals

No multi-tenancy, content workflow approvals, schedule-based publishing, notifications, file uploads, comments, full-text search, AI article generation, translation of article content, public user registration, or external billing. No microservices, queue or cache infrastructure in the MVP.

## 3. Actors and permissions

| Actor | Allowed capabilities |
| --- | --- |
| Anonymous visitor | List/read **published** posts only |
| Administrator | Sign in/out; list all posts; create/edit/delete drafts; publish/unpublish |
| Anonymous MCP client | List/read published posts |
| MCP client with draft-scoped credential | Public reads and **create draft only**; never edit, publish, unpublish or delete |

Exactly one administrator account is provisioned via a secrets-aware CLI. There is no user registration, invitation or role administration UI.

## 4. MVP functional requirements

### F01 - Public post list

- Route `/` displays published posts, newest publication first, with pagination.
- Each result shows a title, optional summary, publication timestamp and link.
- Drafts do not appear in listings or direct public requests (including guessed slugs).
- Loading, empty, error and not-found states are supported.

### F02 - Public post detail

- Route `/posts/[slug]` displays published Markdown content only.
- Rendering must not execute HTML, scripts or untrusted links.
- When a post is unpublished, a fresh public read immediately returns 404. Content and HTML are not cached in the MVP.

### F03 - Admin authentication

- Route `/admin/login` permits the provisioned administrator to sign in/out using a password.
- Server-side, PostgreSQL-backed sessions are revocable and expire.
- Unauthorized access to admin API endpoints is denied independently of UI checks.
- Failed sign-ins are rate limited; errors never disclose whether an account exists.

### F04 - Post management

- Route `/admin/posts` lists draft and published posts; create draft at `/admin/posts/new`.
- Draft editor collects `title`, `slug`, optional `summary`, and `body` in Markdown.
- Drafts may be edited/deleted; published posts remain read-only until unpublished.
- Publishing and unpublishing are explicit state transitions with clear confirmation/feedback.
- Slugs are unique, normalized and immutable after creation; invalid state transitions return conflict errors.

### F05 - English/Korean UI localization (browser only)

- Provide English (`en`) and Korean (`ko`) UI labels, forms, status/error messages, navigation and date formatting throughout **both public and admin interfaces**.
- Use a persisted manual language selection, otherwise browser preferences via `navigator.languages` (fallback `navigator.language`); map regional variants such as `ko-KR` to `ko`.
- If neither language is supported, fall back to English. A user must be able to switch language without changing URL or losing page context.
- Routes remain `/`, `/posts/[slug]`, `/admin/login`, `/admin/posts`, etc.; **no `/en` or `/ko` path segments**.
- No locale-based Next.js middleware or API localization. A post's authored title, summary and body are shown unchanged in either UI language.
- The server generates the initial English UI; the browser applies its preferred locale after hydration. A brief initial English presentation is an accepted MVP trade-off. Avoid hydration errors and update the document language when locale changes.
- Public SEO metadata is English-only for now; alternate localized SEO pages are not claimed.

### F06 - REST API and persistence

- NestJS REST endpoints use the public-facing `/api/*` namespace **without numeric versioning**.
- Public reads and authenticated mutations share a normalized camelCase JSON contract, with request validation in the API.
- PostgreSQL stores posts, administrator account, sessions, and restricted API credentials. Schema changes use reviewed Drizzle migrations.
- All non-success API responses follow the same safe, machine-readable error envelope (see F07).
- Expose liveness and restricted readiness endpoints and structured logs.

### F07 - Shared error contract

- Use a typed list of `ApiErrorCode` values in `packages/contracts`; stable codes are shared between NestJS and the web/MCP clients.
- Errors have JSON shape `{ "error": { "code": "POST_NOT_FOUND", "message": "Post not found", "requestId": "..." } }` and For `VALIDATION_FAILED`, `error.issues` may contain a nonempty array of safe field and code pairs.
- `message` is a sanitized English fallback for diagnostics; clients translate the `code` for end users. No raw stack traces, SQL statements, submitted passwords or internal secrets appear in responses.
- Unknown/unexpected failures use `INTERNAL_ERROR` with HTTP 500 and a request ID for log correlation. Unsupported/unrecognized client codes fall back to a generic translated message.
- API status codes are consistent: validation 400, unauthenticated 401, forbidden 403, not found 404, state/slug conflict 409, rate limited 429, unexpected failure 500.

### F08 - Local MCP server

- Use the official TypeScript MCP SDK over **stdio** in a separately launched `apps/mcp` application.
- Implement `list_posts` and `get_post` for public reads; `create_draft` requires a draft-scoped API key.
- MCP tool handlers call REST endpoints, not Drizzle/database APIs. An authenticated MCP draft is still unpublished until the administrator publishes it in the web UI.
- MCP setup, token provisioning, revocation, input validation and failure behavior are documented and tested.

## 5. Post record and business rules

| Field | Description |
| --- | --- |
| `id` | UUID primary key |
| `title` | Required; up to 160 characters (initial limit) |
| `slug` | Required unique normalized lowercase ASCII slug; max 80 characters |
| `summary` | Optional; up to 300 characters |
| `body` | Required Markdown; max 50,000 characters (initial limit) |
| `status` | `draft` or `published` |
| `createdAt`, `updatedAt` | Timestamps |
| `publishedAt` | Timestamp of current publication, null while draft |

- All new posts are drafts.
- Publishing validates the draft and atomically transitions it to `published`.
- Unpublishing changes the status back to `draft` and resets `publishedAt` to null (no publish history).
- Editing or deleting published posts requires unpublishing first.
- Public queries always filter by `published` at the data access boundary; public access to a draft returns 404, not the existence or content of the draft.
- Concurrent state changes must not silently overwrite each other; use conditional updates or transactions.

## 6. Illustrative public-facing API

| Route | Access | Purpose |
| --- | --- | --- |
| `GET /api/posts?page=1&limit=10` | Public | Published list |
| `GET /api/posts/:slug` | Public | Published detail |
| `POST /api/auth/login` | Public form, protected | Sign in; create session |
| `POST /api/auth/logout` | Session | Revoke session |
| `GET /api/auth/session` | Browser | Current admin session / CSRF state |
| `GET /api/admin/posts` | Admin session | All posts |
| `GET /api/admin/posts/:id` | Admin session | Admin detail |
| `POST /api/admin/posts` | Admin session | Create draft |
| `PATCH /api/admin/posts/:id` | Admin session | Edit draft |
| `DELETE /api/admin/posts/:id` | Admin session | Delete draft |
| `POST /api/admin/posts/:id/publish` | Admin session | Publish |
| `POST /api/admin/posts/:id/unpublish` | Admin session | Unpublish |
| `POST /api/integrations/drafts` | Draft-scoped bearer key | Create draft through same service |
| `GET /api/health/live` | Public | Liveness, no sensitive details |
| `GET /internal/health/ready` | API loopback only | Database readiness, restricted |

The `/api` namespace is a **routing boundary**, not a version. Add explicit versioning only if incompatible API changes and client support needs justify it in a future ADR.

## 7. Non-functional requirements

- **Runtime:** Strict TypeScript, React, Next.js, Node.js, NestJS, Drizzle, PostgreSQL.
- **Code quality:** Oxlint/Oxfmt, explicit TypeScript compiler checks, CI on PRs, documented architecture and ADRs.
- **Testing:** Unit, PostgreSQL integration, contract, Playwright end-to-end, MCP protocol/integration tests and deployment smoke checks.
- **Dependency policy:** Every npm package version (including transitive packages) must be at least 72 hours old at installation. Pin stable versions and enforce with pnpm's strict `minimumReleaseAge` policy; no silent exceptions.
- **Security:** HttpOnly/Secure session cookies, same-origin API routing, CSRF/origin protection, sign-in rate limiting, Argon2id hashing, high-entropy restricted MCP key and secrets outside source control.
- **Delivery:** Docker Compose for local PostgreSQL, reproducible migrations/seed, GitHub Actions, Railway deployment target and documented rollback.
- **Reliability:** No-store post/public API reads so newly unpublished content is inaccessible on the next request; safe errors and request IDs in structured logs.
- **UI quality:** Mobile/desktop responsive design, keyboard-accessible controls, accessible contrast, and portfolio-derived light/dark theme via Tailwind/shadcn.

## 8. Acceptance scenarios

| ID | Scenario | Evidence |
| --- | --- | --- |
| A1 | Draft never leaks through public API/web/MCP | Negative integration/E2E tests |
| A2 | Admin creates and publishes a post | Browser/E2E plus public API tests |
| A3 | Unpublishing immediately denies public reads | API/web/MCP regression tests |
| A4 | Unauthorized API mutation and MCP elevated action are denied | Session/CSRF/scope tests |
| A5 | Both interfaces support `en` and `ko` with stable routes | Browser locale tests, no hydration errors |
| A6 | Safe standardized API errors localize by code | Unit/contract/integration tests |
| A7 | CI, pinned dependency policy, local setup and Railway deployment work | Green pipeline and documented clean-clone/deploy checks |
| A8 | MCP creates draft visible only to admin | MCP protocol + API + web verification |

## 9. Future backlog (not part of MVP)

Multi-tenancy; role/approval workflows; scheduling; media uploads; comments; notifications; search; AI article generation; article translation/localization; revisions/rollback; public users; React Native/desktop clients; remote MCP/OAuth; event-driven processing; queues and caches. Each future feature requires a real use case and scoped ADR/implementation plan.

## 10. Accepted decisions and open implementation details

Accepted: NestJS/Express, PostgreSQL/Drizzle, PostgreSQL-backed cookie sessions, typed error codes, `/api/*` without `/v1`, client-only UI localization with `en`/`ko`, portfolio theme + Tailwind/shadcn, pnpm/Turborepo/Oxc, Playwright/Vitest, local stdio MCP, Railway as provisional host.

To verify during M0: stable compatible package versions satisfying the 72-hour rule; same-origin rewrite/cookie roundtrip; SSR auth forwarding; client locale hydration behavior; Railway private networking, ports and CSRF/origin handling; how generated OpenAPI documents shared Zod schemas.

**Scope rule:** Finish a small, secure, polished end-to-end service before adding features.
