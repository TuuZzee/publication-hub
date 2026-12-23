# PR-19 isolated remote MCP probe

Only the owner runs the external checks. [ADR-011](adr/ADR-011-remote-mcp-and-editorial-automation.md) accepts the test transport. **The WorkOS, Go and unattended execution gates are open.** No Railway changes, production data, OpenAI API keys, recurring jobs or article generation. Ordinary API and production Web startup reject any `PH_PROBE_*` setting. Keep these out of .env and deployment settings.

## Before opening a window

1. From the repository root on macOS, use the pinned Node and pnpm versions and Docker Desktop. Complete [local checks](development.md#tests) first. Synthetic signing keys and an ephemeral JWKS test the SDK locally. They cannot establish host eligibility, actual claims or renewal.
2. Approve cost, privacy, a dedicated [WorkOS staging environment](https://workos.com/docs/authkit/environments), one fictional user and one stable HTTPS origin. Use the hosted AuthKit domain. No custom domain or paid SSO. Try Go first if eligible. Follow [ChatGPT connection setup](https://developers.openai.com/plugins/deploy/connect-chatgpt). Reserve a Secure MCP Tunnel if offered and compatible, otherwise obtain approval for a bounded HTTPS development forwarder. **Only** map the reserved origin to `http://127.0.0.1:3190`. Keep it closed during setup. Require TLS, exact host, replacement of client forwarding headers with a single trusted `X-Forwarded-Proto: https`, unbuffered SSE, no redirects, retries, header/body capture or request inspector. Never target 4190, Next dev, Docker, PostgreSQL or a general reverse proxy. Stop if these properties cannot be verified.
3. In [WorkOS Connect](https://workos.com/docs/authkit/mcp), register the exact resource `https://<reserved-host>/api/mcp`. Prefer a pre-registered app with the exact callback shown by ChatGPT and assigned `posts:read` and `posts:draft:create` permissions. No wildcards. If necessary use verified CIMD and restrict environment-wide default custom scopes to those two. Leave DCR off. Stop if you cannot independently determine the expected Connect client ID and staging user subject. Never use email, account tier or a shared ChatGPT client ID alone.
4. Check [OAuth settings](https://developers.openai.com/plugins/build/auth) against the staging issuer's `/.well-known/oauth-authorization-server`. Require exact issuer, HTTPS endpoints, JWKS at `/oauth2/jwks` on that issuer, code + PKCE S256, state, compatible client authentication and the exact resource on authorization and token exchange. Custom scopes are advertised by Web even if WorkOS only lists standard OIDC scopes. Request offline access only if supported and needed for refresh. Only the host handles codes and tokens.

## Disposable database and launchers

Build before entering a clean interactive zsh. Keep that shell open through cleanup. Stop on any error, occupied port or existing container. Never reuse a database from another project or run. Use a private terminal without tracing, recording or shared history.

```sh
pnpm install --frozen-lockfile
pnpm --filter @publication-hub/contracts build
pnpm --filter @publication-hub/api build
env -i PATH="$PATH" HOME="$HOME" /bin/zsh -f
```

```sh
umask 077
probe_secret() { node -p "crypto.randomBytes(32).toString('base64url')"; }
export POSTGRES_PASSWORD="$(probe_secret)"
docker run -d --name ph-pr19-db -p 127.0.0.1:54339:5432 \
  -e POSTGRES_USER=publication_hub_test -e POSTGRES_DB=publication_hub_test \
  -e POSTGRES_PASSWORD postgres:18.7-bookworm
export TEST_DATABASE_URL="postgresql://publication_hub_test:$POSTGRES_PASSWORD@127.0.0.1:54339/publication_hub_test"
unset POSTGRES_PASSWORD
probe_sql() { docker exec ph-pr19-db psql -U publication_hub_test -d publication_hub_test -v ON_ERROR_STOP=1 -c "$1"; }
docker exec ph-pr19-db pg_isready -h 127.0.0.1 -U publication_hub_test
```

Wait for readiness, repeating only the last command. Then migrate and add a single fictional public article.

```sh
node apps/api/dist/database/migrate.js --test
probe_sql "INSERT INTO posts (title, slug, body, status, published_at) VALUES ('Test sky', 'probe-public', 'Fictional clouds.', 'published', now())"
probe_records() { probe_sql "SELECT slug,status,published_at,created_at,updated_at,count(*) OVER (PARTITION BY slug) AS copies FROM posts ORDER BY slug"; }
probe_records
```

Enter the reserved origin and staging IDs at the prompts. Use canonical HTTPS origins without paths or trailing slashes. Each window lasts at most one hour. Keep the Web process free of DB and consent settings.

```sh
export NODE_ENV=test HOST=127.0.0.1 LOG_LEVEL=info
export SESSION_SECRET="$(probe_secret)" WEB_PROXY_SECRET="$(probe_secret)"
read 'PUBLIC_BASE_URL?Reserved HTTPS origin: '
read 'PH_PROBE_ISSUER?Staging https://<name>.authkit.app: '
read -s 'PH_PROBE_CLIENT?Approved client ID: '
read -s 'PH_PROBE_SUBJECT?Approved subject: '
export PUBLIC_BASE_URL PH_PROBE_ISSUER PH_PROBE_CLIENT PH_PROBE_SUBJECT
probe_dir="$(mktemp -d)"
export PH_PROBE_MODE=identify PH_PROBE_CONSENT_FILE="$probe_dir/observed"
export PH_PROBE_UNTIL="$(node -p 'new Date(Date.now()+3600000).toISOString()')"
probe_api() {
  node apps/api/dist/mcp/probe-server.js &
  api_pid=$!
}
probe_stop_api() { kill "$api_pid" && wait "$api_pid"; }
probe_api
(
  unset SESSION_SECRET TEST_DATABASE_URL PH_PROBE_CLIENT PH_PROBE_SUBJECT
  unset PH_PROBE_MODE PH_PROBE_CONSENT_FILE PH_PROBE_CONSENT
  exec node apps/web/scripts/mcp-probe.mjs
) &
web_pid=$!
```

Check both are running. These local requests simulate the trusted TLS hop. Expect 200 with exact resource, issuer and scopes, then 401 with the absolute metadata challenge. Both require no-store.

```sh
kill -0 "$api_pid" "$web_pid"
curl -i -H 'X-Forwarded-Proto: https' http://127.0.0.1:3190/.well-known/oauth-protected-resource/api/mcp
curl -i -X POST -H 'X-Forwarded-Proto: https' http://127.0.0.1:3190/api/mcp
```

## Owner evidence and stop conditions

Open the approved forwarder from a **separate clean shell**. Repeat through HTTPS without supplying forwarding headers. Verify the forwarder strips spoofed headers, and that all other paths, including readiness, are unavailable.

```sh
curl -i "$PUBLIC_BASE_URL/.well-known/oauth-protected-resource/api/mcp"
curl -i -X POST "$PUBLIC_BASE_URL/api/mcp"
curl -i "$PUBLIC_BASE_URL/internal/health/ready"
```

1. **Identify without enrolment.** Add the exact MCP URL in ChatGPT with OAuth. Test an unauthorized staging identity first. Expect denial and no observation file. Connect as the approved test user. Expect denial again. Only a valid signed [Connect user token](https://workos.com/docs/authkit/connect/token-claims) with exact issuer, audience, client, subject and read scope can write a fresh 0600 file containing just the consent ID (`sid`). It grants nothing. Stop the API and correlate the event, account, application, consent and time privately against staging records. Never print or share tokens or IDs. If correlation fails or reconnect replaces consent, stop for review. Do not automatically adopt a new binding.

```sh
probe_stop_api
stat -f '%Sp %z bytes' "$PH_PROBE_CONSENT_FILE"
```

Only after explicit verification and approval, load the observed ID privately and reconnect with the same grant.

```sh
export PH_PROBE_CONSENT="$(<"$PH_PROBE_CONSENT_FILE")"
unset PH_PROBE_CONSENT_FILE
export PH_PROBE_MODE=read
probe_api
```

2. **Read and renew.** Refresh tool discovery. Check authenticated `server/discover` with revision 2026-07-28, `list_posts` and `get_post` for `probe-public`. Confirm the unauthorized identity remains denied and write is absent. Verify a new successful read after access-token expiry without login or expanded grants, using provider events. If renewal exceeds the window, stop both listeners and obtain approval for another bounded window with the same DB and binding. Never shorten validation or enable legacy fallback.
3. **Supervised manual write.** After approval run the mode change below with `manual`. Refresh tools. Require write scope and a non-read-only annotation. Ask for exactly one `create_draft` with `{"fixture":"manual"}`, no extra fields or retries. Respect confirmation. Run `probe_records`. Require exactly one `pr19-manual-probe`, status draft, null publication time, invisible to public list and detail. Confirm via private operator SQL and the public checks below. No admin page is exposed through the tunnel. Return to read mode immediately.

```sh
probe_change_mode() {
  probe_stop_api
  export PH_PROBE_MODE="$1"
  probe_api
}
probe_change_mode manual
```

Pause here for the supervised call. Then check for the draft, a public list containing only the published fixture, and a public detail 404.

```sh
probe_records
curl -i http://127.0.0.1:4190/api/posts
curl -i http://127.0.0.1:4190/api/posts/pr19-manual-probe
probe_change_mode read
```

4. **Scheduled read first.** Only after all manual checks and owner approval, refresh tools and use [Tasks](https://help.openai.com/en/articles/10291617-scheduled-tasks-in-chatgpt) to request one `get_post` for `probe-public` at a specific time inside the window. No repeats. Confirm actual API activity without interaction, then stop the task. A UI confirmation alone is insufficient.
5. **Separate scheduled write approval.** Check `probe_records` for an empty scheduled slot. Only after explicit approval run `probe_change_mode scheduled`, refresh tools and request one scheduled `create_draft` with `{"fixture":"scheduled"}` at an approved time. No retries. Do not approve a paused action to count it as unattended. Stop the task and switch back to read mode. Require exactly one new `pr19-scheduled-probe` draft, unchanged manual record and no publication. Check public exclusion as above using the scheduled slug, then stop the API. A conflict, timeout, lost receipt or disconnect requires reconciliation via `probe_records`, never resubmission. Cancellation cannot roll back a committed transaction.
6. **Record the outcome** per step as unattended, approval required, failed or unavailable. Keep tier, UTC times, actual protocol, renewal evidence, validated operation, request IDs, HTTP status, safe error code and row counts. A transport 200 may carry a tool error. No tokens, cookies, identifiers for people or grants, raw arguments, draft bodies or screenshots of secrets.
7. **Fallback and teardown.** If Go cannot run unattended, cancel its tasks, close the tunnel, stop both listeners, disconnect and revoke its consent and refresh families at WorkOS. Reconcile first. Only with an empty scheduled slot, no pending execution and fresh approval may one workspace attempt use a distinct user and consent. Repeat identification and read checks with a fresh observation directory and secrets, keeping the same database, scheduled slug and manual record. Never replay manual creation or replace an occupied slot. If prerequisites fail or neither account succeeds unattended, stop for owner review. Do not start PR-20 or remove stdio.

After all attempts, repeat teardown for any remaining access. For live processes use `probe_stop_api` and `kill "$web_pid"`. Unset the binding, confirm no pending tasks or access, run `probe_records` and retain the database until uncertainty is resolved. Only with owner cleanup approval remove each private observation file and its directory, run `docker rm -fv ph-pr19-db` for this disposable container and exit the shell.

## Limits of the evidence

The test profile accepts RS256 only. JWKS requests have a two-second timeout, 64 KiB maximum, five-minute cache and 30-second refresh cooldown. Issuer shape cannot prove tenant isolation. Verify the staging environment independently. Stop on incompatible claims, key endpoints or host protocol.

Web admits 60 requests per minute and NestJS 40, each with four concurrent exchanges and a ten-second deadline. The adapter limits JSON to 640 KiB and streamed output to 1 MiB. Six write attempts per API process include invalid fixture submissions and conflicts. These budgets reset on restart. Only PostgreSQL uniqueness survives restarts. No durable contributor rights, revocation, production quotas or editorial automation are implemented.
