# Development guide

Publishing Hub is a TypeScript publishing service for a single administrator and anonymous readers. The repository slug is `publication-hub`. M0 established the workspace, PostgreSQL sessions, same-origin routing, browser localization, and the test infrastructure. M1 PR-04 established the domain schema, shared contracts, standard errors, and OpenAPI. PR-06 completed the authenticated administrator API. M1 concluded with structured diagnostics, private database readiness, and opt-in local API docs. M2 PR-08 completed the public reader. PR-09 completed the protected administrator workflow. PR-10 verified the public and administrator interfaces. M3 PR-11 adds scoped machine credentials and the draft-only REST endpoint.

## Getting started

Use Node.js **26.14.0** and pnpm **12.26.0**, pinned in [`.nvmrc`](../.nvmrc) and [`package.json`](../package.json). With those versions active, install and validate the workspace.

```sh
pnpm install --frozen-lockfile
pnpm check
```

`pnpm check` runs `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build`. Run `pnpm format` to apply Oxfmt formatting.

## Run the apps

The web dev command reads the root `.env` and uses `PUBLIC_BASE_URL` for its loopback host and port. Open the `Local` URL the command prints. Exported shell values take precedence, and the default is [127.0.0.1:3000](http://127.0.0.1:3000/).

```sh
pnpm --filter @publication-hub/web dev
```

In another terminal, build and start the API. The public liveness URL at [127.0.0.1:3000/api/health/live](http://127.0.0.1:3000/api/health/live) forwards to NestJS and returns `{"status":"ok"}`.

```sh
pnpm build
pnpm --filter @publication-hub/api start
```

The API defaults to `HOST=127.0.0.1` and `PORT=4000`. Set `HOST=0.0.0.0` for a container listener. If `DATABASE_URL` is set, apply migrations first, configure a signing secret and public origin, and then start the API. Development liveness can run without a database or signing secret. The post endpoints require a migrated PostgreSQL database. Use `LOG_LEVEL` to set NestJS logging to `error`, `warn`, `info`, or `debug`. Development defaults to `info`, and production and tests default to `warn`.

### Routing and sessions

Next.js rewrites `/api/:path*` to the same path on `API_INTERNAL_ORIGIN`, which defaults to `http://127.0.0.1:4000`. Export an override before **both** building and starting Next.js. Changing the runtime variable alone does not change the compiled rewrite. Set `PUBLIC_BASE_URL` on the API and web server when deploying so the API can verify browser origins and SSR can select the correct cookie.

Generate a signing secret with `node -p "require('node:crypto').randomBytes(32).toString('base64url')"` and set it as `SESSION_SECRET` in the ignored `.env`. Local HTTP on loopback uses `ph.local.sid`. Production requires an HTTPS `PUBLIC_BASE_URL` and uses `__Host-ph.sid` with `Secure`. Both cookies use `HttpOnly`, `SameSite=Lax`, `Path=/`, no `Domain` attribute, and an eight-hour maximum age. The store uses the API's existing PostgreSQL pool.

For TLS termination, set `TRUSTED_PROXY_IP` to the immediate peer's literal IP only after verifying that ingress strips incoming forwarding headers, sets the HTTPS protocol itself, and prevents a bypass path to Next.js or NestJS. NestJS trusts only the configured socket peer and validates mutation origins against `PUBLIC_BASE_URL`. Local checks exercise HTTPS attributes and proxy decisions with simulated forwarded headers. A real HTTPS browser roundtrip and the deployed network boundary still need verification.

SSR reads only the configured session cookie, sends it to the fixed API origin without following redirects, and disables caching. The test-only SSR page displays a success or failure message without rendering the cookie or CSRF token. The API fixture has a separate loopback-only entrypoint and requires the dedicated test database. Normal API startup has no fixture controller.

The homepage renders English during SSR and initial hydration. After hydration it chooses the saved manual language, the first supported browser language, or English. The switcher updates the document language and stores the choice when browser storage is available. URLs stay the same.

## Local PostgreSQL and migrations

Use Docker with the Compose plugin. Copy [`.env.example`](../.env.example) to `.env` for local development or export the variables in your shell. The defaults and credentials are for the two local container instances. Update the URL when changing a database port or password.

```sh
cp .env.example .env
docker compose up -d --wait db
pnpm db:migrate
```

The development database listens on `127.0.0.1:54329` by default and keeps its data in a named volume. Stop it with `docker compose stop db`. To discard the local development data and recreate the database, run `docker compose --profile test down --volumes`, then repeat the startup and migration commands. This reset also tears down the disposable test service.

`pnpm db:generate` generates migrations from [the API schema](../apps/api/src/database/schema.ts). Review the SQL and migration metadata before committing them. The first migration initializes the Drizzle journal. The second creates `public.user_sessions` for `connect-pg-simple`. The third migration, `0002_domain_schema`, creates `posts` and `admin_users` and preserves existing sessions. PostgreSQL serializes migration runs against the same database. Repeating `pnpm db:migrate` is safe. Run migrations explicitly before starting an API that needs the updated schema.

## Public reader

Visit [the local reader](http://127.0.0.1:3000/) after starting PostgreSQL, applying the migrations, and running the API and web app as described above. Use `pnpm db:seed` for optional fictional content. The list is at `/` and accepts the same `page` and `limit` parameters as the public API. Published articles are at `/posts/[slug]`. Invalid pagination, out-of-range pages, an empty publication list, and an unavailable API each have distinct feedback.

The server-only reader uses `API_INTERNAL_ORIGIN` to read the NestJS API anonymously with `cache: "no-store"` and redirects disabled. It validates shared response schemas and requires published entries. Article metadata and its page share a request-scoped read. The API still controls publication visibility. Fresh loads see the current state. Reader links disable prefetch and show a localized pending indicator during navigation. Direct requests deliver complete HTML for readers with JavaScript disabled. Browser back/forward history may retain previously rendered content.

The reader maps the portfolio palette to local Tailwind and shadcn/ui variables. See the palette in the [technical design](technical-design.md#10-design-system-from-portfolio). The header offers System, Light, and Dark. System follows OS changes and remains usable through CSS in a JavaScript-disabled browser. An explicit theme is stored independently from language. The English interface renders on the server, then the browser applies a saved language choice, a supported browser preference, or English. Dates use UTC. Switching languages preserves the URL and authored Markdown.

`react-markdown` renders CommonMark on the server with raw HTML disabled. Links permit HTTP, HTTPS, and relative destinations. External links have `noopener noreferrer`. Images allow HTTPS and relative sources, load directly in the browser, and suppress referral information. The URL policy rejects executable schemes, protocol-relative URLs, and obfuscated scheme prefixes.

### Public API

- `GET /api/posts?page=1&limit=10` returns published summaries and pagination metadata, ordered by publication time and ID descending. The total counts published posts only.
- `GET /api/posts/:slug` returns a published post with its full Markdown body. A draft or unknown slug returns `POST_NOT_FOUND` with HTTP 404. A malformed slug returns `VALIDATION_FAILED` with HTTP 400.

Both endpoints return `Cache-Control: no-store`. Each list request reads its count and rows from a single database snapshot. Page offsets may shift between requests when publication changes.

`PostsRepository` owns SQL and row locks. `PostsService` validates draft input, enforces lifecycle rules, and serializes responses. To edit, delete, publish, or unpublish a post, an internal caller supplies the last-seen `updatedAt`. The service checks it and the starting status while holding a PostgreSQL row lock. A stale write returns `POST_STATE_CONFLICT`; callers should reload before retrying. A missing row returns `POST_NOT_FOUND`.

Drafts can be edited, deleted, or published. Published posts must be unpublished before editing or deleting them. Unpublishing clears `publishedAt`, and republishing sets a new publication time. Updates and transitions advance `updatedAt` to the later of current database time at millisecond precision and the previous timestamp plus one millisecond. This can put the timestamp slightly ahead of wall time under rapid writes. The protected administrator API exposes these mutations.

## API contracts and OpenAPI

`packages/contracts` exports strict Zod schemas for creating and updating drafts, reading and listing posts, pagination, and the safe administrator identity. Drafts use lowercase ASCII slugs with single hyphens between groups. An omitted update field keeps its existing value. Set `summary: null` to clear it. Responses use camelCase keys and UTC timestamps with milliseconds.

Pagination accepts canonical decimal query strings. Omit `page` or `limit` for defaults of 1 and 10. The accepted ranges are 1 through 999,999,999 for `page` and 1 through 50 for `limit`. Blank values, leading zeroes, signs, decimals, repeated keys, and extra query parameters fail validation. Parsed pagination values are numbers. List responses use `{ data, pagination: { page, limit, total } }` and omit full Markdown bodies.

The API returns `{ error: { code, message, requestId } }` for errors, with optional allowlisted validation issues. The server assigns a fresh UUID to each API request and sends it as `X-Request-Id`. The web app maps error codes to English or Korean messages and uses a localized fallback for unknown codes.

Build the API and export OpenAPI 3.1 as JSON. The specification covers production liveness, public post reads, session authentication, and administrator post operations. It includes shared contracts as reusable schemas.

```sh
pnpm build
node apps/api/dist/openapi/main.js > /tmp/publication-hub-openapi.json
```

The generator uses Zod's JSON Schema conversion, and an API unit test validates the resulting document. Set `ENABLE_API_DOCS=true` in the local API environment and restart to serve Swagger UI at `/api/docs` and OpenAPI JSON at `/api/openapi.json`. Both URLs work through Next.js and directly on NestJS. Swagger's assets come from the pinned local package. The flag defaults to `false` and production startup rejects `true`. Private probes and test fixtures are excluded from the specification.

### Logging and health

Set `LOG_LEVEL` to `error`, `warn`, `info`, or `debug`. Development defaults to `info` and uses human-readable logging. Production uses newline-delimited JSON and defaults to `warn`, as do tests. Use `info` to enable request completion records. Find the response's `X-Request-Id` in the structured message to correlate a request with its safe error diagnostic and, at `debug`, timed database operations.

```json
{
  "level": "log",
  "timestamp": 1796774400000,
  "context": "HttpRequest",
  "message": {
    "event": "http.request",
    "requestId": "b0e1ac31-9c84-4cef-9227-c3544177742e",
    "method": "GET",
    "route": "/api/posts",
    "status": 200,
    "durationMs": 4.13,
    "outcome": "success",
    "interrupted": false
  }
}
```

Request records use registered route templates or an unmatched marker. A disconnect before headers uses a null status. Database debug records contain fixed operation names, timing, outcome, a request ID when available, and a broad failure category. Logs omit request values, headers, raw URLs, SQL, parameters, and raw exception details.

`GET /api/health/live` is public and independent of PostgreSQL. Probe `GET /internal/health/ready` from the API's own loopback interface, for example with `curl -i http://127.0.0.1:4000/internal/health/ready`. It returns 200 on success or a sanitized 503 if PostgreSQL is unavailable. The API uses a read-only probe with a 1-second query timeout and the pool's 5-second connection/acquisition timeout. Forwarded requests and non-loopback peers receive 404. Next.js only rewrites `/api/*`. [Readiness ADR](adr/ADR-009-private-readiness.md)

### Request and response safety

NestJS sends `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, and a server-generated `X-Request-Id`. Post, session, health, documentation, and error responses use `Cache-Control: no-store`. JSON bodies have a 640 KiB limit to accommodate escaped Unicode Markdown within the 50,000-character schema bound. Node applies its HTTP header limit before the API receives the request. Shared schemas continue to bound login inputs, pagination and path parameters.

Malformed JSON returns 400 with `VALIDATION_FAILED`. An over-limit body retains 413 with the same code. Framework client rejections without a specific mapping use `REQUEST_REJECTED` and retain their HTTP status. An unregistered route or method returns 404 with `NOT_FOUND`. Unexpected server failures return 500 with `INTERNAL_ERROR`. The API stores and returns Markdown as text. The public reader applies the Markdown policy above.

## Tests

`pnpm test` runs workspace unit tests. Use `pnpm --filter @publication-hub/api test` for the API unit tests alone.

Run the integration and browser checks with the dedicated test service. Use the root `.env` from the Compose setup or export `TEST_DATABASE_URL` explicitly.

```sh
export API_INTERNAL_ORIGIN=http://127.0.0.1:4100
pnpm check
docker compose up -d --wait db-test
pnpm db:migrate:test
pnpm test:integration
pnpm exec playwright install chromium
pnpm test:e2e
docker compose stop db-test
```

The test service defaults to `127.0.0.1:54330` and stores its data in memory. Use the dedicated `publication_hub_test` database and role in `TEST_DATABASE_URL`. The harness refuses overlapping development configuration and creates fresh databases from PostgreSQL's `template0` for integration suites. It drops them after use. Keep the test service disposable.

Playwright starts the production web build on port 3100 and the test NestJS entrypoint on port 4100. It supplies an ephemeral signing secret and seeds deterministic reader posts and a separate administrator in isolated PostgreSQL. The fixture-disabled web server on port 3101 reads a separate empty PostgreSQL fixture behind NestJS on port 4101. The web server on port 3102 exercises an unavailable upstream. Browser coverage includes the public article and pagination flows, Markdown safety, theme and locale preferences, plus the established rewrite, session, CSRF, Swagger, and readiness checks.

The PR workflow runs `pnpm check`, starts and migrates the Compose test database, runs integration tests, installs Chromium with `pnpm exec playwright install --with-deps chromium`, and runs the smoke tests.

### Browser accessibility coverage

Run the full browser suite with `pnpm test:e2e`. To focus on axe and keyboard checks, run `pnpm test:e2e e2e/accessibility.spec.ts` after the web build and test database setup.

The English and Korean lifecycle tests cover sign-in, draft creation and editing, preview, publication, unpublishing, deletion, and sign-out. Targeted tests verify focus order, skip navigation, associated field errors, dialog actions, unsafe navigation, session loss, account-menu recovery, and protected browser history. Responsive checks use 320px, 375px, 768px, and 1280px widths, with a narrow editor and long Markdown case. Theme checks cover system behavior, explicit preferences, and representative light and dark contrast.

The test-only dependency `@axe-core/playwright@4.14.1` runs applicable WCAG 2.0, 2.1, and 2.2 A/AA rules across ten states, including both public page types, login, the administrator list and forms, inline validation, preview, read-only detail, and an open confirmation. Chromium automation and keyboard checks cover these states. A screen-reader audit, other browser engines, and deployment-specific HTTPS and ingress verification remain outside this run.

## Dependency maintenance

Run `pnpm audit:deps` during dependency updates and regular maintenance. Review and track reported advisories. Prefer an exact, compatible patched version that meets the 72-hour release-age policy. Review the lockfile changes and run a frozen install and the relevant checks before merging.

The persistence pins are Drizzle ORM `0.45.4`, Drizzle Kit `0.31.11`, `pg` and `@types/pg` `8.23.1`, and Playwright `1.65.2`. The API uses the existing Vitest `5.1.2` pin. Compose uses [PostgreSQL 18.7 on Bookworm](https://hub.docker.com/_/postgres). Drizzle Kit loads TypeScript through `tsx`. The workspace removes its unused legacy loader dependency, which otherwise resolves an advisory-affected esbuild. Install scripts are allowed for the pinned esbuild, Parcel Watcher, and SWC versions in the graph. Recheck the override when upgrading Drizzle Kit. [Drizzle Kit loader change](https://github.com/drizzle-team/drizzle-orm/blob/main/changelogs/drizzle-kit/0.31.10.md)

PR-08 pins `next-themes` `0.4.6` and `react-markdown` `10.1.0`. The reader UI primitives are owned locally and configured in `apps/web/components.json`.

M0 PR-03 pins `express-session` `1.19.0`, `connect-pg-simple` `10.0.0`, and `next-intl` `4.16.3`. The full lockfile remains subject to the 72-hour release-age policy.

## Administrator workflow

After building and migrating, provision an administrator with the CLI below and sign in at [127.0.0.1:3000/admin/login](http://127.0.0.1:3000/admin/login). Match the browser address to `PUBLIC_BASE_URL`. Local HTTP uses the default web cookie name. Set `PUBLIC_BASE_URL` in both processes when using HTTPS.

- `/admin/login` signs in the provisioned administrator.
- `/admin/posts` lists drafts and published posts with the same pagination inputs as the API.
- `/admin/posts/new` creates a draft. Its slug is fixed after creation.
- `/admin/posts/[id]` edits or deletes a draft, publishes it, or unpublishes a read-only post. Clear the summary field and save to remove the summary.

Each protected page checks the session with an uncached server request. Browser writes use the same-origin API rewrite and retrieve a session-bound CSRF token immediately before the request. The token stays in memory and credentials stay out of application storage and page payloads. Login and logout re-enter the app through a document navigation so page access reflects the new cookie. Admin links recheck the session on each document request. The admin frame hides restored back/forward snapshots while it reloads to verify session access. The account menu removes the administrator email when session status is unavailable and offers a retry.

Writes use the last-seen `updatedAt` as the revision precondition. On a conflict, the editor keeps its text and requires an explicit reload to open the new revision. Save or cancel edits before publishing. Unpublishing and deleting require confirmation. Browsers can warn before leaving a dirty editor. Explicitly confirming a conflict reload discards the edits without a second prompt. A published post is read-only until unpublished.

The administrator UI requires JavaScript for sign-in and mutations. The Chromium suite uses disposable PostgreSQL, a provisioned fixture administrator, and separate draft records for the UI workflow. The suite uses one Chromium worker and disposable fixture databases. Tests create uniquely identified posts and clean them up through the API. Login throttling runs in a separate fixture process so it cannot exhaust other tests’ login allowance.

## Administrator API and local data

Use `pnpm admin:bootstrap --email admin@example.test --password-stdin` after building and migrating. The CLI requires a pipe or redirected private input with exactly one password line. Use a unique password of 15 to 128 characters with at least one non-whitespace character. Repeated patterns are rejected. Protect any secret source supplying standard input. Provisioning normalizes the email, hashes with Argon2id, and serializes the single-account insert in PostgreSQL.

For local credential recovery, run `pnpm admin:reset-local` in an interactive terminal. The script builds the API and contracts, prompts for the email (default `admin@example.test`), and confirms the replacement and new password. The underlying stdin CLI still accepts `--replace-local`. It uses the local Compose development database and role on the configured loopback port. Replacing the account creates a new administrator ID, so prior sessions can no longer authenticate. Posts stay in the database.

`pnpm db:seed` explicitly creates a fictional published post and a draft on the loopback Compose development database. Each sample is inserted in a transaction with its initial publication when applicable, so an interrupted publication rolls back the draft and can be retried. A rerun preserves existing slugs, including edited records and any draft left by the older seed CLI. The command preserves administrator accounts, sessions, and existing content. Bootstrapping the administrator is a separate command.

Login returns `{ authenticated: true, administrator: { id, email }, csrfToken }`. Session status returns that shape or `{ authenticated: false }`. Keep the CSRF token in application memory and send it as `X-CSRF-Token` on logout and administrator writes. The browser supplies the same public `Origin`. The API checks the existing Fetch Metadata protections when those headers are present. Logout returns 204 and destroys the stored session.

Administrator list and detail endpoints are `GET /api/admin/posts` and `GET /api/admin/posts/:id`. Listing includes drafts and published summaries, ordered by `updatedAt DESC, id DESC`. Use the last-seen `updatedAt` as `X-Expected-Updated-At` on PATCH, DELETE, publish, and unpublish. Missing or malformed revisions fail with 400. Stale revisions return a conflict. All of these responses use `Cache-Control: no-store`.

The login limiter permits five failed or pending checks per directly connected socket peer in a fixed 60-second window. Success refunds the attempt. The process allows five concurrent credential checks across all peers. It retains at most 256 peer windows, reclaims expired entries when admitting new peers, and uses one shared overflow window for excess or unidentified peers. Browser traffic from a single Next.js proxy shares that proxy's budget. The limiter ignores forwarding headers and email addresses. Validate the actual ingress path before relying on per-browser identification, and revisit the process-local design before scaling out.

Playwright creates a fresh PostgreSQL database and a random administrator password for the browser run. The existing fixture server is loopback-only and test-only. Production requires a reachable `DATABASE_URL`, a random `SESSION_SECRET`, an HTTPS `PUBLIC_BASE_URL`, and `ENABLE_API_DOCS=false`. Configure `API_INTERNAL_ORIGIN` for the Next.js build and server. Set `TRUSTED_PROXY_IP` only to the immediate proxy's literal IP after confirming that it replaces client-supplied forwarding headers. M4 needs to verify Railway private networking, the API-local readiness probe, proxy behavior, and the browser login/logout roundtrip over real TLS with the Secure, HttpOnly, SameSite=Lax, host-only `__Host-ph.sid` cookie. Local tests simulate HTTPS and exercise the real loopback rewrite.

## Draft-only integration credentials

Build the API and contracts with `pnpm build` and apply the migration with `pnpm db:migrate` before issuing a credential. Both CLI commands use `DATABASE_URL` and require database access from a trusted operator environment. Issuance requires permission to insert credential rows and read their generated IDs. Revocation requires permission to read IDs and update revocation timestamps. Review the target database before running either command.

Issue a credential with `pnpm api-key:issue --expires-in-days 30`. Choose a whole number from 1 to 365. The CLI writes the token once to stdout after PostgreSQL saves its hash. It writes the credential ID, scope, and expiration to stderr. Keep the ID for revocation and store the token in a private secret store. Keep the token out of tracked files, command arguments, shell history, and diagnostic output.

To verify a newly issued credential locally, capture it in a shell variable and send it through curl's configuration input. This example uses the default loopback web origin and creates one draft. Pick a fresh slug on a subsequent run.

```sh
draft_token="$(pnpm --silent api-key:issue --expires-in-days 30)"
printf 'header = "Authorization: Bearer %s"\n' "$draft_token" |
  curl --fail-with-body --config - \
    --header 'Content-Type: application/json' \
    --data '{"title":"Integration smoke check","slug":"integration-smoke-check","body":"# Draft"}' \
    http://127.0.0.1:3000/api/integrations/drafts
unset draft_token
```

A successful request returns HTTP 201 with a draft and `publishedAt: null`. The administrator can open it from the post list, and public reads return 404 for its slug. Use the response's `X-Request-Id` to correlate an error. HTTP 401 `INVALID_API_KEY` covers missing, malformed, unknown, expired, and revoked credentials. HTTP 403 `INSUFFICIENT_SCOPE` covers a scope mismatch. HTTP 400 `VALIDATION_FAILED` means the draft fields need correction, and HTTP 409 `SLUG_CONFLICT` means the slug is already in use.

Run `pnpm api-key:revoke --id "<credential-uuid>"` with the ID from issuance. Revoking an already-revoked ID succeeds without changing its original revocation time. An unknown ID exits with an error. To rotate, issue a replacement, update the consumer, then revoke the prior ID. Expired credentials must be replaced. Machine credentials remain independent when the local administrator is replaced.

PR-12 will use the token from private local MCP configuration. M4 will verify production HTTPS and ingress handling. NestJS rejects duplicate Authorization fields it receives and rejects comma-joined values. The current Next.js rewrite forwards only one of two duplicate Authorization fields in an HTTP/1.1 request. Production ingress must reject duplicates before forwarding requests to Next.js.
