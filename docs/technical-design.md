# Publishing Hub - Technical Design

**Version:** 0.2 (decision baseline)  
**Updated:** 2026-12-07  
**Source requirements:** `docs/PRD.md`  
**Repository:** `publication-hub`  
**Status:** M0–M3 complete. PR-14 deployed to Railway with [operator-reported acceptance](deployment-railway.md#verification-status). PR-15 is in review. [Public release requires owner approval](publication-checklist.md).

## 1. Accepted architecture decisions

| Concern | Choice | Reason |
| --- | --- | --- |
| Web | One Next.js App Router/React app | Share deployment and UI foundation between public and admin |
| API | NestJS with Express adapter | Structured modules, guards and conventional middleware integration |
| Data | PostgreSQL with Drizzle ORM/Kit and `pg` driver | SQL visibility, migrations, constraints and transactions |
| Auth | `express-session` + `connect-pg-simple`, PostgreSQL store | Server-side revocable browser sessions; no JWT lifecycle in MVP |
| MCP auth | Separate single-scope bearer API credential | Draft-only machine access does not inherit administrator privileges |
| Shared contracts | Zod runtime schemas/types in `packages/contracts` | One validation/error-code definition for server and consumers |
| API docs | Generated OpenAPI from shared schemas | Documentation matches types/runtime validation |
| Public routing | Same-origin `/api/*`, **no `/v1`** | Simple public namespace and cookie topology |
| UI localization | Client-only `next-intl` provider, `en` and `ko`, no locale routes | Avoid URL/i18n routing for a small bilingual UI |
| UI | Tailwind CSS 4 + shadcn/ui, portfolio-derived palette | Consistency with portfolio without sharing runtime code |
| Monorepo | pnpm workspaces + Turborepo | Independent apps, shared contracts and consistent tasks |
| Quality | Strict TS, Oxlint, Oxfmt, Vitest, Playwright | A compact, testable engineering baseline |
| MCP transport | Official TypeScript SDK, local stdio process | Small integration; no remote OAuth service |
| Deployment | Railway web + private API + PostgreSQL | One provider, internal service-to-service routing |

Pin mutually compatible stable releases during M0; do not silently accept RC/pre-release dependencies. Follow `docs/adr/` for rationale and non-goals. A different implementation is allowed only after a reviewed ADR that explains why the prior approach failed.

## 2. Topology and request paths

```mermaid
flowchart TB
  Reader[Anonymous reader] -->|HTTPS| Edge[Railway TLS termination]
  Admin[Administrator browser] -->|HTTPS and session cookie| Edge
  Client[Local MCP client] -->|stdio| MCP[Local MCP server]
  MCP -->|HTTPS published reads and draft submissions| Edge
  Edge --> Web["Public Web · Next.js · port 3000<br/>Reader and admin pages"]
  subgraph Private["Railway private network"]
    API["NestJS · port 4000<br/>Authorization, post lifecycle and transactions"]
    DB[("PostgreSQL 18<br/>Posts, administrator, sessions and credential hashes")]
    API -->|Drizzle| DB
  end
  Web -->|"Same-origin /api/* rewrite"| API
  Web -.->|Server-rendered reads| API
```

The edge terminates TLS and must replace untrusted protocol headers. Web checks for one HTTPS indication, strips forwarding headers and attaches a private proof on API rewrites. NestJS validates that proof before session handling. Browser login requires the configured origin. Authenticated mutations also require the session’s CSRF token. Web forwards the session cookie explicitly for server-rendered administrator reads. [Ingress decision](adr/ADR-010-railway-web-ingress.md)

`/health/live` and `/api/health/live` check Web and API liveness. Only the API loopback interface accepts the database probe at `/internal/health/ready`. [Readiness decision](adr/ADR-009-private-readiness.md)

- **Browser** uses `https://<web-domain>/api/*`. Do not make the browser call a separate API origin or expose the API process publicly on Railway.
- **Next.js** hosts public/admin pages and forwards `/api/:path*` to NestJS's **same path** `/api/:path*`. The `/api` prefix remains present both publicly and internally; Nest sets it once (`setGlobalPrefix('api')`).
- **NestJS** is the sole owner of authorization, validation, content mutations and database access. Next.js page guards are UX only.
- **Local MCP server** launches through stdio from an MCP client, uses an HTTP client to reach the web site's `/api/*` proxy, and never opens database connections.
- **Railway** can supply internal `*.railway.internal` DNS for the API and PostgreSQL networking. Web and API bind on `::` on ports 3000 and 4000 respectively. The browser connects to the public Web origin.
- **Local development** can proxy from Next.js `localhost:3000` to NestJS `localhost:4000` with the same public `/api/*` shape.

## 3. Repository and ownership

```text
publication-hub/
├── apps/
│   ├── web/
│   │   ├── src/app/                  # /, /posts/[slug], /admin/...
│   │   ├── src/components/ui/        # shadcn/ui components
│   │   ├── src/i18n/                 # client provider, English/Korean dictionaries
│   │   ├── src/lib/api/              # typed REST client and SSR/browser adapters
│   │   └── src/styles/
│   ├── api/
│   │   ├── drizzle/                  # versioned migrations
│   │   └── src/
│   │       ├── posts/                # controllers, service, repository
│   │       ├── auth/                 # sessions, sign-in/out, guards
│   │       ├── integrations/         # restricted machine credential endpoint
│   │       ├── database/             # Drizzle schema and connection providers
│   │       └── common/               # error filter, request IDs, logging
│   └── mcp/
│       └── src/                      # stdio server + REST API consumer
├── packages/
│   └── contracts/                    # Zod schemas, API error codes/types
├── docs/
│   ├── PRD.md
│   ├── technical-design.md
│   ├── implementation-plan.md
│   └── adr/
├── e2e/                              # Playwright scenarios
├── .github/workflows/
├── compose.yaml                      # local PostgreSQL only
├── pnpm-workspace.yaml
├── turbo.json
└── AGENTS.md
```

- `packages/contracts` must not import NestJS, Next.js, PostgreSQL schema, user credentials, network adapters or environment values.
- `apps/api` owns Drizzle's schema, migrations, entity persistence and all post business rules. `apps/web` and `apps/mcp` are API consumers.
- Do not create a shared UI package without a second real UI application. No microservices or queue in MVP.

## 4. Dependency version and supply-chain policy

Use pnpm version supporting `minimumReleaseAge`; pin **Node LTS and pnpm exact versions after checking compatibility and release dates**. Make the policy explicit at the monorepo root:

```yaml
# pnpm-workspace.yaml (release-age policy)
packages:
  - 'apps/*'
  - 'packages/*'
minimumReleaseAge: 4320 # minutes = 72 hours
minimumReleaseAgeStrict: true
minimumReleaseAgeIgnoreMissingTime: false
trustLockfile: false
```

This policy must include transitive npm dependencies and must not silently allow newer packages through exceptions. Prefer older stable compatible releases when a desired release is too fresh. If there is no qualifying release, stop and report the conflict instead of bypassing the policy. Use a committed `pnpm-lock.yaml` and `pnpm install --frozen-lockfile` in CI. Never set `trustLockfile: true` to bypass verification. Confirm the effective behavior using the exact pinned pnpm release during M0.

Use reviewed, pinned action references for GitHub Actions. Package age reduces exposure to immediately malicious releases but does not replace audits, lockfile review or vulnerability patching.

Reference: https://pnpm.io/settings and https://github.com/pnpm/pnpm/blob/main/pnpm/docs/settings/dependency-resolution.md

## 5. Database model and invariants

### `posts`

| Column | Schema |
| --- | --- |
| `id` | UUID PK |
| `title` | `varchar(160) not null` |
| `slug` | `varchar(80) not null unique`; normalized lowercase ASCII; immutable |
| `summary` | `varchar(300)` nullable |
| `body` | `text not null`; Markdown, input max 50,000 chars |
| `status` | Enum or constrained text: `draft`, `published` |
| `created_at`, `updated_at` | `timestamptz not null` |
| `published_at` | `timestamptz null` |

The partial index on `(published_at DESC, id DESC)` supports published reads. A database check pairs published status with a publication timestamp and draft status with a null timestamp. PostgreSQL assigns the UUID and initial timestamps. `createdAt` stays fixed, and draft updates preserve the immutable slug.

`PostsRepository` owns SQL predicates, projections, and transactions. `PostsService` validates draft input and current publishable content, checks state and revisions, and validates the serialized DTOs. The public controller delegates only list and detail reads.

Each internal mutation takes a PostgreSQL row lock and compares the current status and the caller's last-seen canonical `updatedAt` in the same transaction. A missing row returns `POST_NOT_FOUND`. A row with an incompatible status or stale revision returns `POST_STATE_CONFLICT`. This also prevents a stale operation from succeeding after a publish/unpublish cycle. Accepted updates and transitions set `updated_at` to the later of database statement time truncated to milliseconds and the previous time plus one millisecond. Publication uses the same tick for `published_at`, and unpublishing clears it. Rapid writes can advance the logical timestamp slightly ahead of wall time.

### `admin_users`

The `admin_users` migration defines generated UUIDs, a unique normalized email, a required password hash, and creation and update timestamps. The provisioning CLI creates the single administrator under a PostgreSQL table lock and stores only an Argon2id hash. The shared administrator DTO contains only `id` and `email`.

### `user_sessions`

M0 creates `public.user_sessions` through a Drizzle migration and configures `express-session` with `connect-pg-simple`. The store reuses the API pool and table creation by the middleware is disabled. M1 reuses the table for administrator session state.

### `api_credentials`

`id` UUID PK; `key_hash` unique; `scope='posts:draft:create'`; created/expiry/revocation timestamps. A trusted operator issues an opaque token from 32 bytes of Node.js cryptographic randomness. The CLI prints it once after persistence. PostgreSQL stores the SHA-256 hex digest of the entire token under a unique index. The integration guard accepts Bearer authentication only. Each request checks the digest, expiration, revocation, and exact scope before calling the same draft service used by the administrator API. The credential table has no administrator foreign key, so replacing the local administrator preserves machine credential lifetimes. Browser authorization continues to require its separate session and CSRF checks.

The additive PR-13 migration adds a nullable display name and draft-attempt window state. Management endpoints require an administrator session with Origin and CSRF checks on writes. The issuance response alone contains the plaintext key. Metadata and management responses use no-store. Revocation changes the existing credential row.

An authenticated and appropriately scoped draft request reserves one attempt in a short PostgreSQL transaction. The transaction locks the credential row and uses the database clock to allow 30 attempts per 60-minute fixed window beginning at the first admitted attempt. The reservation commits before the shared draft service validates or inserts a post. Expired and revoked credentials fail before the rate limit is evaluated. This per-credential policy requires separate ingress-wide controls before deployment.

**Migrations:** Drizzle Kit-generated, reviewed SQL changes applied as a controlled deployment step; no implicit automatic migration on every API startup. The API connects at startup when `DATABASE_URL` is set. Integration tests use `TEST_DATABASE_URL` to reach a separate loopback-only PostgreSQL instance and create a fresh database per suite.

## 6. REST API surface

All browser calls use `/api/*` on the web origin; NestJS implements the same route namespace.

| Method / path | Credential | Behavior |
| --- | --- | --- |
| `GET /api/posts?page=1&limit=10` | None | Published posts only, max page size 50 |
| `GET /api/posts/:slug` | None | Published detail; draft returns generic 404 |
| `POST /api/auth/login` | Login form | Verify password, regenerate session ID |
| `POST /api/auth/logout` | Session | Invalidate session and clear cookie |
| `GET /api/auth/session` | Browser | Auth state, anti-CSRF state if authenticated |
| `GET /api/admin/posts` | Admin session | List drafts/published |
| `GET /api/admin/posts/:id` | Admin session | Admin detail |
| `POST /api/admin/posts` | Admin + CSRF | Create draft |
| `PATCH /api/admin/posts/:id` | Admin + CSRF | Edit draft |
| `DELETE /api/admin/posts/:id` | Admin + CSRF | Delete draft |
| `POST /api/admin/posts/:id/publish` | Admin + CSRF | Publish |
| `POST /api/admin/posts/:id/unpublish` | Admin + CSRF | Unpublish |
| `POST /api/integrations/drafts` | Scoped bearer | Create draft only, same PostsService |
| `GET /api/health/live` | None | No-sensitive-detail liveness |
| `GET /internal/health/ready` | API loopback only | Database readiness |
| `GET /api/openapi.json`, `GET /api/docs` | Local opt-in only | Generated OpenAPI and self-hosted Swagger UI |

`GET` never mutates data. Public list sorting is `publishedAt DESC, id DESC`. Normalized API DTOs use camelCase; database columns use snake_case. Validate title/slug/summary/body and pagination with shared Zod schemas. If invalid data reaches an ORM exception, only a safe application code is returned.

Create and update inputs are strict. Draft creation requires a normalized lowercase ASCII slug. Update input accepts title, summary, and body only, and requires at least one of them. Omission keeps the field value, and `summary: null` clears it. Read timestamps are ISO 8601 in UTC with millisecond precision. The list DTO uses `{ data, pagination: { page, limit, total } }` with summary items that omit the full Markdown body.

The query parser accepts only canonical positive decimal strings. Missing `page` and `limit` default to 1 and 10. Page is capped at 999,999,999 and limit at 50. Arrays from repeated parameters, unknown keys, blank or whitespace-padded values, signs, leading zeroes, decimals, and values outside the range return validation errors. The parser returns numbers. The maximum offset remains a safe JavaScript integer. PostgreSQL uses a single read-only repeatable-read snapshot for the list and count. Offsets can shift across requests if publications change. Malformed slugs fail validation with 400, while a well-formed slug for a draft or missing post returns the same 404.

Generate OpenAPI 3.1 with `node apps/api/dist/openapi/main.js` after building the API. Zod 4 supplies input and output schemas. The spec validator runs in the API unit suite. The spec lists liveness, published reads, and the authenticated admin API. It describes their pagination and slug parameters, shared responses, and request-ID and cache headers.

## 7. Standardized errors: a first-class contract

Define `API_ERROR_CODES` / `ApiErrorCode` and the envelope schema in `packages/contracts`. The API uses a global Nest exception filter to map all known error classes and unexpected errors to this one format; clients do not parse text or framework-generated error shapes.

```json
{
  "error": {
    "code": "POST_STATE_CONFLICT",
    "message": "Post cannot be modified in its current state",
    "requestId": "63ae20af-1e25-474a-99a9-389591070a91"
  }
}
```

For `VALIDATION_FAILED`, `error.issues` can contain a nonempty array of strict objects such as `{"field":"title","code":"REQUIRED"}`. Fields are `title`, `slug`, `summary`, `body`, `page`, `limit`, `email`, and `password`. Issue codes are `REQUIRED`, `INVALID_TYPE`, `INVALID_FORMAT`, `TOO_SHORT`, `TOO_LONG`, and `OUT_OF_RANGE`. The contract accepts field names and issue codes only. `requestId` is a server-generated UUID for every API request. The API replaces inbound IDs and returns the same value in `X-Request-Id` and the error body. Do not expose raw `exception.message`, stack traces, SQL, filesystem paths, infrastructure identifiers, session IDs or secrets.

| HTTP | Example code(s) | Use |
| --- | --- | --- |
| 400 | `VALIDATION_FAILED` | Invalid request inputs |
| 401 | `AUTH_REQUIRED`, `INVALID_CREDENTIALS`, `INVALID_API_KEY` | Missing/invalid identity |
| 403 | `CSRF_INVALID`, `FORBIDDEN`, `INSUFFICIENT_SCOPE` | Anti-CSRF rejection or insufficient permission |
| 404 | `POST_NOT_FOUND`, `NOT_FOUND` | Missing resource, or draft requested publicly |
| 409 | `SLUG_CONFLICT`, `POST_STATE_CONFLICT`, `CONFLICT` | Known slug or state conflicts and generic HTTP conflicts, including duplicate administrator email |
| 429 | `RATE_LIMITED` | Sign-in or API throttling |
| 500 | `INTERNAL_ERROR` | Unexpected failure; generic response only |
| 503 | `SERVICE_UNAVAILABLE` | Dependence unavailable, only if appropriate |

The global Nest filter handles controller, parser, routing, and session middleware errors. It maps only named PostgreSQL constraints with an explicit application meaning. Unknown unique constraint failures remain internal errors. Server-side failure logs include the safe code, HTTP status, route template, request ID, and error category. Unmapped framework 4xx statuses use `REQUEST_REJECTED` and keep their HTTP status. Parser and schema failures keep the established `VALIDATION_FAILED` response.

Localized client messages are keyed by error **code** (`en` and `ko`). MCP preserves the machine-readable code (for example in structured tool error data or a stable text prefix) and returns `isError: true` when appropriate. Unknown codes use a generic translated fallback; server English `message` remains sanitized for API consumers and does not represent localization.

Recommended contract tests: mapping of Nest HTTP exceptions and Zod issues, unknown error fallback, request ID propagation, error envelope parsing, translation dictionary coverage, and no raw exception/secret leakage.

## 8. Browser authentication and security

1. Browser submits credentials to `POST /api/auth/login` on the same public origin.
2. NestJS validates inputs, rate limits attempts, verifies the Argon2id hash and regenerates the session ID on success.
3. Session record persists in PostgreSQL via `connect-pg-simple`. Production cookie: `__Host-ph.sid`, `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, no `Domain`, bounded expiry (proposed eight hours). Loopback HTTP development uses a separate `ph.local.sid` cookie and keeps the other attributes apart from `Secure`.
4. Admin API guards load the session and verify the admin identity on each request. Session expiry and logout invalidate access server-side.
5. State-changing browser requests require same-origin Origin/Fetch Metadata verification and a session-bound CSRF token (unless M0 proves another mature equivalent control and documents it). Apply origin protection to sign-in too. Reject unexpected origins; do not trust arbitrary `X-Forwarded-*` values without a controlled proxy configuration.
6. Browser does not store auth credentials, bearer tokens or session IDs in localStorage. Do not use JWT for the MVP. MCP bearer credentials are never treated as an admin session.

Next.js server-side reads of protected admin data must explicitly forward the **specific incoming cookie** to a **fixed trusted API origin**, not all incoming headers to arbitrary destinations. Next.js server components cannot assume cookies accompany server-to-server fetches automatically. Distinguish 401 (login needed) from 403 (forbidden) in UI while preserving server protection.

M0 exercises a separate loopback-only API fixture and a gated SSR page. SSR forwards only the selected cookie to the validated API origin and disables caching and redirects. The API rewrite's destination is compiled at build time. Playwright builds and starts Next.js with the same value and uses a dedicated PostgreSQL test service.

HTTPS checks cover cookie attributes, exact trusted socket peers, and rejection of unexpected Origin, Fetch Metadata, and protocol headers. Before enabling proxy trust in deployment, require the TLS ingress to overwrite client-supplied forwarding headers and block origin bypass. A real HTTPS browser roundtrip remains a deployment verification task.

Login and session status return a safe administrator identity and session-bound CSRF token when authenticated. Anonymous status is explicitly unauthenticated and creates no persistent session. Successful login regenerates the ID and rotates CSRF state. Authorization rechecks the stored administrator on every protected request. The process-local limiter keeps up to 256 socket-peer windows plus one overflow window, and caps concurrent credential checks process-wide. Clients sharing a relay share its budget until the ingress is verified for per-browser identity. Operational commands and the documented local verification limits are in the [development guide](development.md).

Administrator listing uses the shared summary and pagination DTOs with `updatedAt DESC, id DESC` ordering. The protected PATCH, DELETE, publish, and unpublish routes pass `X-Expected-Updated-At` into the existing post service after validating the timestamp. Creating a draft uses the same service without a revision precondition.

Each administrator page verifies `GET /api/auth/session` before rendering protected content. Server reads forward only the expected session cookie and validate the existing contracts. The page payload excludes the session response and its CSRF token. Browser mutations retrieve the token via same-origin session status, keep it in memory for that operation, and submit the last-seen revision when required. NestJS validates permissions, Origin, CSRF, and post state. Administrator links and auth transitions use document navigation to get fresh protected data. The editor applies successful mutation responses locally and preserves unsaved fields on revision conflicts.

A dirty editor registers a browser leave warning for document navigation and reload. Successful creation or deletion, an explicitly confirmed reload, and a confirmed successful sign-out release that warning before navigating. The browser controls prompt text and availability. The account menu discards displayed identity when it cannot verify session status and keeps a retry action available.

## 9. Client-only localization (no localized URLs)

Routes are exactly:

```text
/                      published list
/posts/[slug]          published detail
/admin/login           sign-in
/admin/posts           admin list
/admin/posts/new       create draft
/admin/posts/[id]      edit draft or published read-only detail
```

Use `next-intl` as a **client-component provider only**, with dictionaries inside `apps/web/src/i18n`. **Do not** create `app/[locale]`, i18n redirects, locale rewrites, or locale-matching Next.js `proxy.ts` middleware. User-facing translated UI lives in client components; server components may load data and pass serializable props.

Locale selection order on initial client mount:

1. Valid explicit saved choice from browser localStorage.
2. First supported language in `navigator.languages` (fall back to `navigator.language`). Normalize regional codes, e.g. `ko-KR` to `ko`.
3. English (`en`) fallback.

A manual language switch updates React locale state and the stored preference without navigating to another URL. Default both server render and initial hydration to English to avoid a markup mismatch, then apply the browser-resolved locale in an effect and set `document.documentElement.lang`. The visible English-to-Korean transition is accepted for MVP; **do not claim a flash-free, server-localized UX**. If localization later becomes critical for SEO or first paint, introduce a separate SSR or cookie strategy in a future ADR.

Text localization covers navigation, form labels, status, validation errors, alerts, dates, theme controls and administrative feedback. API remains locale-neutral, using error codes; article content remains a single authored language. English-only HTML metadata and no `hreflang` localized URL alternates in MVP.

References: https://next-intl.dev/docs/usage/configuration , https://nextjs.org/docs/app/guides/internationalization

## 10. Design system from portfolio

The existing portfolio is **not** a dependency. Copy the visual values into local CSS semantic tokens and implement Tailwind CSS 4 + shadcn/ui in `apps/web`.

| Token | Light | Dark |
| --- | --- | --- |
| Surface | `#faf9f6` | `#17191c` |
| Panel | `#f0eee8` | `#22252a` |
| Text | `#242629` | `#f5f4f0` |
| Muted | `#595d63` | `#b5b8bf` |
| Divider | `#dedbd4` | `#393d44` |
| Interactive | `#a34312` | `#f39a60` |
| Interactive hover | `#80330d` | `#ffb384` |
| Focus | `#a34312` | `#f39a60` |
| Accent | `#d96b28` | `#d96b28` |

Use system UI font, compact typography, generous whitespace, subtle dividers, accessible focus-visible outlines and a System/Light/Dark preference. Map shadcn semantic variables (`background`, `foreground`, `card`, `primary`, `ring`, `border`) intentionally; audit contrast and states. Keep public pages minimal/editorial, admin pages functional with shadcn forms, tables, dialogs and alerts. The local shadcn/ui controls use the stronger portfolio borders for inputs and preserve the 68rem site and 65ch prose widths. `next-themes` sets the root `data-theme` and uses independent browser storage. CSS follows the OS theme when the attribute is absent.

Verified source: https://github.com/TuuZzee/portfolio/blob/main/src/styles/global.css . Do not import portfolio runtime CSS, personal assets or biography.

## 11. MCP boundary

`apps/mcp` exposes:

| Tool | API call | Credential |
| --- | --- | --- |
| `list_posts` | `GET /api/posts` | None |
| `get_post` | `GET /api/posts/:slug` | None |
| `create_draft` | `POST /api/integrations/drafts` | Scoped bearer |

- Use official TypeScript SDK's **stdio** transport and validate tool inputs with shared Zod schemas.
- MCP stdout is reserved for protocol messages: diagnostics/logs go to stderr.
- The local Node.js process reads `PH_MCP_API_BASE_URL` and optional `PH_MCP_API_KEY` from the host's environment. The MCP host launches the compiled server via stdio. Its REST client calls the Next.js `/api/*` rewrite, which forwards to NestJS and PostgreSQL.
- Public reads are anonymous. Only `create_draft` attaches the Bearer credential. NestJS enforces draft creation scope and the administrator remains responsible for publication.
- The SDK serves stdio only. The REST client rejects redirects, bounds time and response size, and asks the caller to verify the slug after an uncertain write. It has no database or administrator session access.
- API credentials must not grant admin session access, and `POST /api/integrations/drafts` calls the same PostsService used by the browser admin create workflow.
- Write integration tests for handshake, positive reads, denied draft access, draft creation, revoked key and inability to publish/unpublish.

## 12. Caching, reliability, and operations

- Set `Cache-Control: no-store` for post API reads and session endpoints; use dynamic/no-store rendering for public content and admin pages. Avoid CDN caching of HTML/post responses.
- The Next.js reader calls NestJS over `API_INTERNAL_ORIGIN` with anonymous, uncached GETs and rejects redirects and malformed responses. The article and metadata share a request-scoped read. The read path distinguishes public 404s from upstream failures.
- Publicly unreadable drafts and newly unpublished posts must return 404 on the **next fresh request**. Browser back/forward history may still show prior client-held data; ensure new network reads never return it.
- Use structured logs with a request ID, route, method, outcome, duration and redaction. Avoid logging cookies, bearer tokens, passwords or full draft bodies.
- NestJS emits production JSON and human-readable development logs. `LOG_LEVEL` supports `error`, `warn`, `info`, and `debug`. Development defaults to `info`, and production and tests default to `warn`. Request completions are informational. Debug adds correlated database operation names and timing without SQL or its values.
- Public `/api/health/live` stays independent of PostgreSQL. Private `/internal/health/ready` probes PostgreSQL only from API-local loopback and is outside the Next.js rewrite. [ADR-009](adr/ADR-009-private-readiness.md)
- Serve Swagger UI and OpenAPI JSON only with explicit non-production opt-in. Production rejects `ENABLE_API_DOCS=true`. Health, docs, post, session and error responses use `no-store`.
- Serve JSON with `nosniff` and `no-referrer`. The body parser limits JSON to 640 KiB and shared schemas bound individual inputs. The API preserves Markdown as text. The reader renders CommonMark to React with raw HTML disabled and an explicit URL policy. Links accept HTTP, HTTPS, and relative paths. Images accept HTTPS and relative paths with browser-side loading and no referrer.
- Environment variables: `DATABASE_URL`, local-only `TEST_DATABASE_URL`, `SESSION_SECRET`, `PUBLIC_BASE_URL`, `API_INTERNAL_ORIGIN` (web build and server), `WEB_PROXY_SECRET` for Railway or `TRUSTED_PROXY_IP` for a verified fixed peer, `ENABLE_API_DOCS` (non-production), `HOST`, `PORT`, MCP client API origin/token as needed. Use `.env.example` for local defaults.
- Deploy the separate Web and API images and private PostgreSQL through a reviewed Railway rollout after CI. API runs Drizzle migrations as a pre-deploy command. The production Web ingress checks ambiguous authorization and authenticates the HTTPS assertion before the API handles sessions. [Deployment runbook](deployment-railway.md) · [ADR-010](adr/ADR-010-railway-web-ingress.md)

Reference: https://docs.railway.com/networking/private-networking

## 13. Test strategy

| Level | Required coverage |
| --- | --- |
| Static | Oxfmt check, Oxlint, strict TS/typecheck, build, frozen install + age check |
| Unit | Domain status changes, slug validation, auth/scope rules, error code mappings, locale resolution |
| API integration | Migrated isolated Postgres, CRUD/publish/unpublish, 400/401/403/404/409/429, cookie/CSRF, no draft leak |
| Contracts | Zod request/response/error schema, public DTOs, localized error keys and OpenAPI coverage |
| Web Playwright | Admin login -> draft -> publish -> public read -> unpublish -> hidden -> logout; locales en/ko, fallback, themes |
| MCP integration | Protocol handshake, read/list, scoped draft write, revocation, no privilege escalation |
| Deployment smoke | HTTPS/Set-Cookie roundtrip, database migration, public/private routes, no-store visibility |

Use isolated test DB credentials/fixtures. Avoid hard-coding implementation tests to time-sensitive external services. Coverage should prioritize meaningful behavior over arbitrary percentages.

## 14. Risks and M0 validation gates

| Risk | Required early validation |
| --- | --- |
| pnpm age enforcement | Pinned pnpm recognizes all settings; rejects under-age direct/transitive packages and stale lockfile policy bypass |
| NestJS/Drizzle/Zod integration | Selected stable compatible versions compile, validate, migrate and produce a consistent contract |
| Next.js proxy/cookies | Same-origin rewrite preserves Cookie/Set-Cookie, HTTP method/body and session after reload |
| SSR authentication | Server-to-server admin fetch forwards only trusted cookie to fixed internal origin |
| CSRF behind proxy | Realistic proxy headers cannot bypass origin/session protections |
| Client-only i18n | Browser preference and saved override work; no locale URL changes or hydration errors |
| Error consistency | Every handled/unexpected error returns stable shape/code/requestId and no stack/internal values |
| Theme | Light/dark token mapping meets basic contrast and keyboard requirements |
| Railway topology | Private web -> API connectivity, public web hostname and env/port config tested before release |

**Deferred technical switches:** JWT/OIDC, versioned API routes, SSR i18n, distributed caches, queues, background workers or a remote MCP server. Do not adopt these speculatively.

## 15. References and source documents

- Product requirements: `docs/PRD.md`
- Delivery plan: `docs/implementation-plan.md`
- Architecture decisions: `docs/adr/`
- Portfolio source CSS: https://github.com/TuuZzee/portfolio/blob/main/src/styles/global.css
- pnpm release age: https://pnpm.io/settings
- NestJS/Drizzle: https://docs.nestjs.com/data/drizzle
- NestJS sessions: https://docs.nestjs.com/http/session
- NestJS CSRF: https://docs.nestjs.com/security/csrf
- NestJS validation: https://docs.nestjs.com/application/validation
- Next.js rewrites: https://nextjs.org/docs/app/api-reference/config/next-config-js/rewrites
- next-intl provider: https://next-intl.dev/docs/usage/configuration
- Drizzle migrations: https://orm.drizzle.team/docs/drizzle-kit-generate
- MCP TypeScript SDK: https://github.com/modelcontextprotocol/typescript-sdk
- Oxc: https://oxc.rs/docs/guide/usage/linter
- Railway: https://docs.railway.com/networking/private-networking
- OWASP CSRF: https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html
