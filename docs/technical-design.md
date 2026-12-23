# Publishing Hub - Technical Design

**Version:** 0.2 (decision baseline)  
**Updated:** 2026-12-23

**Source requirements:** `docs/PRD.md`  
**Repository:** `publication-hub`  
[Delivery milestones](implementation-plan.md)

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

Use stable releases and record architecture changes in a [decision record](adr/).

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

Web preserves the `/api` prefix on private requests. NestJS enforces access even when a client skips page guards. Local development mirrors this routing on loopback. [Local routing](development.md#routing-and-sessions)

## 3. Repository and ownership

[Web](../apps/web/src/) owns pages, UI, localization and HTTP adapters. [API](../apps/api/src/) owns authentication, integrations, post operations, errors and observability. [MCP](../apps/mcp/src/) runs locally. [Playwright scenarios](../e2e/) exercise their integration.

- `packages/contracts` must not import NestJS, Next.js, PostgreSQL schema, user credentials, network adapters or environment values.
- `apps/api` owns Drizzle's schema, migrations, entity persistence and all post business rules. `apps/web` and `apps/mcp` are API consumers.
- Do not create a shared UI package without a second real UI application. No microservices or queue in MVP.

## 4. Dependency version and supply-chain policy

Pin compatible stable Node.js, pnpm and dependency versions after checking release dates. The [workspace policy](../pnpm-workspace.yaml) enforces a 72-hour minimum age for direct and transitive packages, rejects missing release times and rechecks the lockfile. Use an older qualifying release or report the conflict. CI requires the committed frozen lockfile and pinned action revisions. [Audit and upgrade procedure](development.md#dependency-maintenance)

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

An authenticated and appropriately scoped draft request reserves one attempt in a short PostgreSQL transaction. The transaction locks the credential row and uses the database clock to allow 30 attempts per 60-minute fixed window beginning at the first admitted attempt. The reservation commits before the shared draft service validates or inserts a post. Expired and revoked credentials fail before the rate limit is evaluated. Web also applies [per-process request limits](deployment-railway.md#hosted-revalidation).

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
| `GET /api/admin/integrations/credentials` | Admin session | List credential metadata |
| `POST /api/admin/integrations/credentials` | Admin + CSRF | Issue a draft key and reveal it once |
| `POST /api/admin/integrations/credentials/:id/revoke` | Admin + CSRF | Revoke a key |
| `POST /api/integrations/drafts` | Scoped bearer | Create draft only, same PostsService |
| `GET /api/health/live` | None | No-sensitive-detail liveness |
| `GET /internal/health/ready` | API loopback only | Database readiness |
| `GET /api/openapi.json`, `GET /api/docs` | Local opt-in only | Generated OpenAPI and self-hosted Swagger UI |

`GET` never mutates data. Public list sorting is `publishedAt DESC, id DESC`. Normalized API DTOs use camelCase; database columns use snake_case. Validate title/slug/summary/body and pagination with shared Zod schemas. If invalid data reaches an ORM exception, only a safe application code is returned.

Create and update inputs are strict. Draft creation requires a normalized lowercase ASCII slug. Update input accepts title, summary, and body only, and requires at least one of them. Omission keeps the field value, and `summary: null` clears it. Read timestamps are ISO 8601 in UTC with millisecond precision. The list DTO uses `{ data, pagination: { page, limit, total } }` with summary items that omit the full Markdown body.

The query parser accepts only canonical positive decimal strings. Missing `page` and `limit` default to 1 and 10. Page is capped at 999,999,999 and limit at 50. Arrays from repeated parameters, unknown keys, blank or whitespace-padded values, signs, leading zeroes, decimals, and values outside the range return validation errors. The parser returns numbers. The maximum offset remains a safe JavaScript integer. PostgreSQL uses a single read-only repeatable-read snapshot for the list and count. Offsets can shift across requests if publications change. Malformed slugs fail validation with 400, while a well-formed slug for a draft or missing post returns the same 404.

[Export the OpenAPI specification](development.md#api-contracts-and-openapi) for request and response schemas.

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
3. Session record persists in PostgreSQL via `connect-pg-simple`. Production cookie: `__Host-ph.sid`, `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, no `Domain`, eight-hour maximum age. Loopback HTTP development uses a separate `ph.local.sid` cookie and keeps the other attributes apart from `Secure`.
4. Admin API guards load the session and verify the admin identity on each request. Session expiry and logout invalidate access server-side.
5. Check Origin and available Fetch Metadata on sign-in and browser mutations. Authenticated writes also require a session-bound CSRF token.
6. Browser does not store auth credentials, bearer tokens or session IDs in localStorage. Do not use JWT for the MVP. MCP bearer credentials are never treated as an admin session.

Anonymous status creates no persistent session. Login rotates CSRF state. Authenticated session responses include a safe administrator identity and CSRF token. The UI distinguishes 401 (login needed) from 403 (forbidden). [Login limits](development.md#administrator-api-and-local-data) · [Proxy trust](adr/ADR-010-railway-web-ingress.md) · [Hosted checks](deployment-railway.md#hosted-revalidation)

Administrator listing uses the shared summary and pagination DTOs with `updatedAt DESC, id DESC` ordering. The protected PATCH, DELETE, publish, and unpublish routes pass `X-Expected-Updated-At` into the existing post service after validating the timestamp. Creating a draft uses the same service without a revision precondition.

Each administrator page verifies `GET /api/auth/session` before rendering protected content. Server reads forward only the expected session cookie and validate the existing contracts. The page payload excludes the session response and its CSRF token. Browser mutations retrieve the token via same-origin session status, keep it in memory for that operation, and submit the last-seen revision when required. NestJS validates permissions, Origin, CSRF, and post state. Administrator links and auth transitions use document navigation to get fresh protected data. The editor applies successful mutation responses locally and preserves unsaved fields on revision conflicts.

A dirty editor registers a browser leave warning for document navigation and reload. Successful creation or deletion, an explicitly confirmed reload, and a confirmed successful sign-out release that warning before navigating. The browser controls prompt text and availability. The account menu discards displayed identity when it cannot verify session status and keeps a retry action available.

## 9. Client-only localization (no localized URLs)

User-facing routes

```text
/                      published list
/posts/[slug]          published detail
/admin                 redirect to the post list
/admin/login           sign-in
/admin/integrations/mcp manage draft credentials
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

### Proposed post-MVP extension — M5

[ADR-011](adr/ADR-011-remote-mcp-and-editorial-automation.md) proposes Streamable HTTP at `/api/mcp` behind Web with OAuth validated by NestJS. It describes the provider evaluation, connection permissions, immutable policy attribution, atomic slot reservation and hosted acceptance tests. The adapter would reuse domain services without granting browser or database access to clients.

The deployed stdio and REST paths above remain authoritative during evaluation. Retirement depends on the [M5 gates](implementation-plan.md#11-proposed-post-mvp-extension---m5). The [isolated PR-19 probe](remote-mcp-probe.md) verifies external access tokens only on test listeners. Production has no remote MCP endpoint.

## 12. Caching, reliability, and operations

- Set `Cache-Control: no-store` for post API reads and session endpoints; use dynamic/no-store rendering for public content and admin pages. Avoid CDN caching of HTML/post responses.
- The Next.js reader calls NestJS over `API_INTERNAL_ORIGIN` with anonymous, uncached GETs and rejects redirects and malformed responses. The article and metadata share a request-scoped read. The read path distinguishes public 404s from upstream failures.
- Publicly unreadable drafts and newly unpublished posts must return 404 on the **next fresh request**. Browser back/forward history may still show prior client-held data; ensure new network reads never return it.
- Correlate requests and database operations by request ID. Exclude credentials, SQL values and content from diagnostics. [Logging and health](development.md#logging-and-health)
- Keep Markdown as text in storage and apply the [reader rendering policy](development.md#public-reader) in Web. [Response headers and input limits](development.md#request-and-response-safety)
- Use the [local environment template](../.env.example) for development and the [Railway runbook](deployment-railway.md) for production variables, migrations and recovery.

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
