# PR-19 isolated remote MCP probe

Only the owner runs the external checks. [ADR-011](adr/ADR-011-remote-mcp-and-editorial-automation.md) accepts the test transport. **The WorkOS, Go and unattended execution gates are open.** No Railway changes, production data, OpenAI API keys, recurring jobs or article generation. Ordinary API and production Web startup reject any `PH_PROBE_*` setting. Keep these out of .env and deployment settings.

## Before opening a window

1. From the repository root on macOS, use the pinned Node and pnpm versions and Docker Desktop. Complete [local checks](development.md#tests) first. Synthetic signing keys and an ephemeral JWKS test the SDK locally. They cannot establish host eligibility, actual claims or renewal.
2. Approve cost, privacy, a dedicated [WorkOS staging environment](https://workos.com/docs/authkit/environments), two fictional users (one approved, one deliberately unapproved) and one stable HTTPS origin. Use the hosted AuthKit domain. No custom domain or paid SSO. Try Go first if eligible. Follow [ChatGPT connection setup](https://developers.openai.com/plugins/deploy/connect-chatgpt). Reserve a Secure MCP Tunnel if offered and compatible, otherwise obtain approval for a bounded HTTPS development forwarder. **Only** map the reserved origin to `http://127.0.0.1:3190`. Keep it closed during setup. Require TLS, exact host, replacement of client forwarding headers with a single trusted `X-Forwarded-Proto: https`, unbuffered SSE, no redirects, retries, header/body capture or request inspector. Never target 4190, Next dev, Docker, PostgreSQL or a general reverse proxy. Stop if these properties cannot be verified.
3. In [WorkOS Connect](https://workos.com/docs/authkit/mcp), register the exact resource `https://<reserved-host>/api/mcp`. Prefer a pre-registered app with the exact callback shown by ChatGPT and assigned `posts:read` and `posts:draft:create` permissions. No wildcards. For verified CIMD, every dynamic client receives all environment default custom scopes, even if unrequested. Restrict defaults to those two in the dedicated staging environment or stop if that exposure is unacceptable. Leave DCR off. Stop if you cannot independently determine the expected Connect client ID and staging user subject. Never use email, account tier or a shared ChatGPT client ID alone.
4. Check [OAuth settings](https://developers.openai.com/plugins/build/auth) against the staging issuer's `/.well-known/oauth-authorization-server`. Require exact issuer, HTTPS endpoints, JWKS at `/oauth2/jwks` on that issuer, code + PKCE S256, state, compatible client authentication and the exact resource on authorization and token exchange. Custom scopes are advertised by Web even if WorkOS only lists standard OIDC scopes. Request `offline_access` for renewal where supported. It is an explicit OIDC request even with CIMD. Only the host handles codes and tokens.

### Plan the grant with the owner

The initial 401 asks for `posts:read`. For a pre-registered client, assigning permissions allows the host to request them. With explicit owner approval and host support, request **both** `posts:read posts:draft:create` in the initial OAuth flow. Identify mode still denies all operations and read mode still hides and rejects writes. Provider consent never approves a manual or scheduled run.

A read-only grant hides `create_draft` even in manual mode. Refreshing tools or refreshing a token cannot add a missing grant. If needed, stop the API and tasks and obtain approval for [explicit reauthorization](#replace-a-grant) with both scopes. A 403 with `insufficient_scope` identifies a provider scope gap. A plain 403 means local denial. Check the binding and mode before proceeding. Never force a write to solicit consent.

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

1. **Identify without enrolment.** Add the exact MCP URL in ChatGPT with OAuth. Test an unauthorized staging identity first. Expect denial and no observation file. Disconnect the negative account and use a separate browser session to avoid silently reusing it. Connect as the approved test user. Expect denial again. Only a valid signed [Connect user token](https://workos.com/docs/authkit/connect/token-claims) with exact issuer, audience, client, subject and read scope can write a fresh 0600 file containing just the consent ID (`sid`). It grants nothing. Stop the API and correlate the event, account, application, consent and time privately against staging records. Never print or share tokens or IDs. Agent tokens are rejected. If correlation fails or reconnect replaces consent, stop for review and follow the [grant procedure](#plan-the-grant-with-the-owner). Do not automatically adopt a new binding.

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

2. **Read and renew.** After every mode, grant or tool change, refresh the app metadata in ChatGPT and start a new conversation. Check the API request log for `mcp.negotiation=supported` and revision `2026-07-28`. A verified `tools/list` or `tools/call` can come first. No `server/discover` prerequisite. Stop on missing or mismatched mirrors, unsupported revision or legacy initialization. Confirm the unapproved identity remains denied, write is absent, and the approved user can list posts and retrieve `probe-public`.

   Record the first successful read time in UTC. Correlate a provider refresh event and a successful read after the first access token expires. Alternatively, wait longer than the provider's verified maximum access-token lifetime plus clock skew from that first read, then request another read on the same connection. Require the same binding, no new login, consent or scope expansion and no competing session. If necessary, stop both listeners and obtain approval for another one-hour window using the same DB and binding. If the lifetime, session continuity or evidence is uncertain, leave the gate open.

3. **Supervised manual write.** After approval run the mode change below with `manual`. Refresh metadata and start a new conversation. Require write scope and a non-read-only annotation. Ask for exactly one `create_draft` with `{"fixture":"manual"}`, no extra fields or retries. Respect confirmation. Run `probe_records`. Require exactly one `pr19-manual-probe`, status draft, null publication time, invisible to public list and detail. Confirm via private operator SQL and the public checks below. No admin page is exposed through the tunnel. Return to read mode immediately.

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

4. **Scheduled read first.** After manual checks and owner approval, refresh metadata and start a new conversation in read mode. Use [Tasks](https://help.openai.com/en/articles/10291617-scheduled-tasks-in-chatgpt) for one `get_post` of `probe-public` at a specific UTC time within the window. Require the expected “Test sky” article and a matching API request ID, time, operation `get_post`, completed HTTP 200 and `mcp.result=success`. Stop the task. A cached answer, early interactive call, approval pause or ambiguous evidence cannot count as unattended. Stop before scheduling a write unless the read passes.
5. **Separate scheduled write approval.** Verify the scheduled slot is empty with `probe_records`. Only after explicit approval run `probe_change_mode scheduled`, refresh metadata and start a new conversation. Schedule one `create_draft` with `{"fixture":"scheduled"}` at the approved UTC time. Never retry. Stop the task and return to read mode. Correlate the actual task time with the successful `create_draft` request ID, receipt and exactly one new `pr19-scheduled-probe` row created in that window. Require draft status, null publication time and an unchanged manual record. Check public exclusion as above using the scheduled slug, then stop the API. Early execution, a pause or manual confirmation fails the unattended gate. Reconcile conflicts, timeouts, missing receipts or disconnects via `probe_records`. Cancellation cannot roll back a committed transaction.
6. **Record evidence.** Keep tier, UTC times, protocol, renewal evidence, validated operation, request IDs, HTTP status, bounded result and counts. Classify each attempt as unattended, approval required, failed, unavailable or inconclusive. HTTP `outcome` covers transport only. A 200 can accompany `tool_error` or `input_rejected`. An interrupted, unknown or absent result cannot prove completion. Keep the gate open on incomplete evidence. Never save tokens, cookies, personal or consent identifiers, raw arguments, draft bodies or screenshots of secrets.
7. **Fallback and teardown.** If Go cannot run unattended, cancel its tasks, close the tunnel, stop both listeners, disconnect and revoke its consent and refresh families at WorkOS. Reconcile first. Only with an empty scheduled slot, no pending execution and fresh approval may one workspace attempt use a distinct user and consent. Repeat identification and read checks with a fresh observation directory and secrets, keeping the same database, scheduled slug and manual record. Never replay manual creation or replace an occupied slot. If prerequisites fail or neither account succeeds unattended, stop for owner review. Do not start PR-20 or remove stdio.

After all attempts, repeat teardown for any remaining access. For live processes use `probe_stop_api` and `kill "$web_pid"`. Unset the binding, confirm no pending tasks or access, run `probe_records` and retain the database until uncertainty is resolved. Only with owner cleanup approval remove each private observation file and its directory, run `docker rm -fv ph-pr19-db` for this disposable container and exit the shell.

## Replace a grant

For replacement consent, retire the old binding, revoke old provider access and refresh families, then repeat deny-only identification with the approved subject, a fresh private directory and no prior consent in the environment. With tasks and the API stopped, confirm the window remains open before running this recovery block in the same shell.

```sh
unset PH_PROBE_CONSENT
probe_dir="$(mktemp -d)"
export PH_PROBE_MODE=identify PH_PROBE_CONSENT_FILE="$probe_dir/observed"
probe_api
```

Explicitly reauthorize in the host, then independently verify the new consent and repeat read and renewal checks before any write. Never automatically accept a changed `sid`. Stop if the host cannot request the necessary grants, retain verified consent or supply renewal evidence.

## Limits of the evidence

The test profile accepts RS256 only. JWKS requests have a two-second timeout, 64 KiB maximum, five-minute cache and 30-second refresh cooldown. Issuer shape cannot prove tenant isolation. Verify the staging environment independently. Stop on incompatible claims, key endpoints or host protocol.

Web admits 60 requests per minute and NestJS 40, each with four concurrent exchanges and a ten-second deadline. The adapter limits JSON to 640 KiB and streamed output to 1 MiB. Six write attempts per API process include invalid fixture submissions and conflicts. These budgets reset on restart. Only PostgreSQL uniqueness survives restarts. No durable contributor rights, revocation, production quotas or editorial automation are implemented.
