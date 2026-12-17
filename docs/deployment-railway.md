# Deploy Publishing Hub on Railway

## Verification status

The operator deployed PR-14 (`d0814d27d421384d7f16e53aef6aacd7532057bb`) to the [public reader](https://web-production-6afe6e31.up.railway.app). GitHub source connections, triggers and the Web domain are managed through Railway. Automatic deployments are disabled on both application services. The operator manually deploys reviewed revisions after CI. [Infrastructure configuration](../.railway/railway.ts)

The operator reported these results for that deployment, including a successful read-only run of [the hosted smoke script](../scripts/smoke-hosted.mjs).

- The homepage, both liveness endpoints and published list loaded. Missing posts and unpublished drafts returned 404. Error and cache headers passed review.
- Anonymous admin API calls were denied and protected pages redirected to login. The provisioned administrator could sign in. Authenticated CSRF and foreign-origin checks rejected invalid requests.
- HTTP-to-HTTPS behavior, forwarding spoofing probes, duplicate Authorization rejection and rejection of a single invalid credential passed through public ingress.
- Local Codex created an unpublished draft over MCP. After revocation, the same credential could no longer write.
- Only Web had a public domain. API and PostgreSQL had no public TCP proxies. Private readiness was inaccessible through Web.

These observations cover the tested requests. Repeat the [hosted checks](#hosted-revalidation) after changes to the edge, networking, HTTP handling or service topology.

**Data is disposable.** The operator reports a persistent 500 MB PostgreSQL volume with no configured backups. The current Trial/Free dashboard requires a Pro upgrade for managed backups. The owner accepts possible loss of demo data for now. Establish and test recovery before storing content that needs to be retained.

## Services

| Service    | Access            | Runtime                       | Deployment health check  |
| ---------- | ----------------- | ----------------------------- | ------------------------ |
| `web`      | Public HTTPS only | Next.js, `::`, port `3000`    | `/health/live`           |
| `api`      | Private network   | NestJS, `::`, port `4000`     | `/api/health/live`       |
| `postgres` | Private network   | Railway PostgreSQL 18, volume | Provider database status |

Web serves the reader and administrator UI, rewrites `/api/*` to API and sends server-rendered reads directly to API over the private network. API owns sessions and business rules. The local stdio MCP process uses the public HTTPS REST origin and runs on the operator’s machine.

Both images build from the repository root with Node 26.14.0 pinned by image digest, pnpm 12.26.0 and a frozen install. The runtime runs as the image’s `node` user with compiled output and production dependencies. The API image contains the Drizzle SQL and journal. The Web build embeds the API's origin without contacting it. A change to the private origin requires a Web rebuild.

## Provision a new environment

1. Create a Railway account and a dedicated empty project. Select the environment, review its [plan and limits](https://docs.railway.com/pricing/free-plan), and restrict the Railway GitHub App’s access to the private `publication-hub` repository.
2. Add PostgreSQL as `postgres` and give it a persistent volume. Review its image major version, storage limit and variable definitions. Keep public networking and TCP proxies disabled. Create `api` and `web` in the same environment and retain the root build context for both. Connect each to the reviewed release branch of the private repository, disable automatic deployment triggers and verify CI passed for the commit to deploy. [GitHub deployment controls](https://docs.railway.com/deployments/github-autodeploys)
3. Generate a Railway domain for **Web only**, targeting port 3000. Keep the domain restricted to authorized verification if the selected plan supports access controls. Otherwise use a dedicated disposable environment with test data. Treat a generated public domain as reachable as soon as it is enabled. Confirm the API's private DNS name in Networking. [Private networking](https://docs.railway.com/networking/private-networking)
4. Add the variables below through Railway, and generate the two secrets independently in a trusted local terminal. Store them directly in Railway's secret or variable controls. Retain both across restarts. Production administrator passwords and MCP keys are provisioned separately.

   ```sh
   node -p 'require("node:crypto").randomBytes(32).toString("base64url")'
   ```

   | Variable              | Service  | Value                                                              |
   | --------------------- | -------- | ------------------------------------------------------------------ |
   | `NODE_ENV`            | Web, API | `production`                                                       |
   | `HOST`                | Web, API | `::`                                                               |
   | `PORT`                | Web, API | `3000` on Web and `4000` on API                                    |
   | `PUBLIC_BASE_URL`     | Web, API | Shared exact `https://<web-domain>` origin                         |
   | `API_INTERNAL_ORIGIN` | Web      | `http://${{api.RAILWAY_PRIVATE_DOMAIN}}:4000` at build and runtime |
   | `DATABASE_URL`        | API      | `${{postgres.DATABASE_URL}}` referencing the private URL           |
   | `SESSION_SECRET`      | API      | Independent base64url secret with at least 32 random bytes         |
   | `WEB_PROXY_SECRET`    | Web, API | Shared base64url secret with at least 32 random bytes              |
   | `ENABLE_API_DOCS`     | API      | `false`                                                            |
   | `LOG_LEVEL`           | API      | `info`                                                             |

   In the dashboard use shared variables for `PUBLIC_BASE_URL` and `WEB_PROXY_SECRET`, referenced by Web and API. Leave `TRUSTED_PROXY_IP` unset. Only the API receives the database URL and session secret. Only the nonsecret internal origin is declared as a Docker build argument. [Railway Docker build variables](https://docs.railway.com/builds/dockerfiles)

5. The reviewed [Railway IaC file](../.railway/railway.ts) uses the pinned `railway@3.22.0` SDK and requires CLI 5.42.1 or newer. Its dashboard-managed inputs are the GitHub source, trigger policy and generated Web domain. Once linked to the intended project and environment, run `railway config plan` to inspect the diff. Keep the default value redaction. If using IaC, apply only after checking the plan for the correct resources, secret preservation and changes to existing volumes. [Railway IaC](https://docs.railway.com/infrastructure-as-code)
6. For dashboard setup, keep the root directory at the repository root and set `RAILWAY_DOCKERFILE_PATH` to `deployment/web.Dockerfile` and `deployment/api.Dockerfile` respectively. Use each Dockerfile’s default command, one replica per service and the table’s health paths with a 120-second timeout. In API Settings, set the **Pre-deploy Command** to `node dist/database/migrate.js`. This runs against private PostgreSQL from the new API image and blocks rollout on failure. [Pre-deploy commands](https://docs.railway.com/deployments/pre-deploy-command)
7. Start PostgreSQL first. Deploy API from the reviewed commit and check the migration and liveness logs. From an API SSH shell, run the private readiness check below. Deploy Web from the same reviewed commit with the final internal origin. Verify the deployment SHA for both services. Routine PR checks need no Railway token and never deploy.

```sh
# In an SSH shell on the running API container
node -e 'fetch("http://127.0.0.1:4000/internal/health/ready").then(async r => { if (!r.ok) process.exit(1); console.log(await r.text()) }).catch(() => process.exit(1))'
```

To build the same two images locally with Docker, run these commands from the repository root. The Web example assumes the API has the DNS alias `api` on an isolated Docker network.

```sh
docker build -f deployment/api.Dockerfile -t publication-hub-api:local .
docker build -f deployment/web.Dockerfile --build-arg API_INTERNAL_ORIGIN=http://api:4000 -t publication-hub-web:local .
```

Both deploy health checks measure process liveness. Web answers its own liveness probe over HTTP and requires a single HTTPS indication from the edge for traffic passed to Next.js. API startup still requires a database connection. The API-local readiness path performs a bounded PostgreSQL probe, responds with 503 on database failure, and is outside the public rewrite. Use the health checks on demand during verification. Continuous external polling can affect sleep behavior. [Railway health checks](https://docs.railway.com/deployments/healthchecks)

### Bootstrap the administrator

From a trusted local shell, connect to the deployed API container with `railway ssh --service api --environment <environment>`. Confirm the target before provisioning. In the remote shell use a fresh password and the intended email. Type the password at the hidden prompt.

```sh
printf 'New administrator password: ' >&2
stty -echo
IFS= read -r ph_admin_password
stty echo
printf '\n' >&2
printf '%s\n' "$ph_admin_password" | node /app/dist/cli/admin-bootstrap.js --email '<administrator-email>' --password-stdin
unset ph_admin_password
```

The bootstrap command creates the first account. If the initial account already exists and is inaccessible, pause writes and use an authorized database recovery from a verified backup or a reviewed account recovery change. The local reset helper is development-only.

## Hosted revalidation

Start with read-only checks. Supply known disposable slugs to check visibility.

```sh
node scripts/smoke-hosted.mjs --origin 'https://<web-domain>' \
  --published-slug '<published-slug>' --draft-slug '<draft-slug>'
```

To verify login and logout in an authorized test environment, provide disposable administrator credentials in `PH_SMOKE_ADMIN_EMAIL` and `PH_SMOKE_ADMIN_PASSWORD` through private environment injection and add `--test-session`. This creates and ends a session. The script never follows redirects and reports pass/fail without printing credentials or responses. `--local` permits a loopback test target, with an explicitly trusted test certificate for session checks.

- Verify public HTTP upgrades to HTTPS, the certificate is valid, and only Web has a public domain or TCP endpoint. Confirm public API docs and private readiness are inaccessible. Check that Railway supplies a single effective HTTPS protocol value and strips or replaces caller forwarding metadata. Never log complete request headers. [Railway edge headers and limits](https://docs.railway.com/networking/public-networking/specs-and-limits)
- Use the browser to sign in, reload a protected page, sign out, and navigate back. Verify the host-only `__Host-ph.sid` cookie has Secure, HttpOnly, SameSite=Lax and Path=/ and the session lasts up to eight hours. The session smoke verifies cookie flags, session roundtrip, authenticated listing, cross-origin and CSRF denial, logout, and denial with the old cookie.
- The production Web ingress rejects multiple or comma-joined Authorization values visible to Node before Next.js handles the request. Have the ingress owner verify ambiguous authorization is rejected at public HTTPS with bounded test traffic and disposable fixtures. If edge normalization can silently reduce ambiguity to one accepted field, obtain a provider-side rejection policy or block public machine writes before release. Local results establish the behavior only after the request reaches Web.
- Web applies aggregate per-process budgets of 30 login and 60 draft POSTs per minute before the rewrite. These budgets include callers without valid credentials, reset on restart, and are shared across clients. They can temporarily throttle valid requests. API counts failed or pending login checks against the immediate socket peer. Browsers behind Web can share its five-attempt minute window. The database independently limits drafts to 30 attempts per credential per hour. API caps JSON bodies at 640 KB. Review provider controls for broader flood protection and accept the process-level limitation explicitly. [Railway edge rules](https://docs.railway.com/networking/edge-rules)
- Verify response `Content-Type`, `X-Content-Type-Options`, `Referrer-Policy`, and request IDs at the public edge. Confirm sessions, authenticated HTML, credential issuance and metadata, and draft responses stay private and uncached. Verify fresh reads change immediately after publishing or unpublishing a disposable article. Inspect HSTS on the deployed HTTPS domain before relying on it and keep edge caching disabled for dynamic administrator and API responses.
- For MCP, authorize a disposable draft credential in the administrator's **Integrations** screen and store it only in the local MCP host. Point `PH_MCP_API_BASE_URL` at the verified Web origin and `PH_MCP_API_KEY` at the private credential. Restart the local stdio client. List published posts, read a published test article, create a uniquely named draft, verify it appears only in admin, revoke the credential, and confirm writes fail while reads still work. Delete the disposable draft through admin when finished. [Local MCP configuration](development.md#local-publishing-hub-mcp-server)
- Record migration, health, cold start, resource and backup evidence, along with the released commit and smoke results. Keep secrets, session IDs, and user-authored content out of the evidence.

## Operations and recovery

- **Networking or startup failure.** Compare Web's build and runtime `API_INTERNAL_ORIGIN`, private DNS, port, deployment SHA, and the API readiness result. A runtime rewrite mismatch stops Web startup. Check platform and API logs by request ID. The application client label is informational. Inspect credentials via Railway’s variables UI without printing them.
- **Failed migration.** Leave the prior API release serving if healthy. Review the command exit status and database connectivity. Check the migration journal and recovery options before retrying. If recovery is unavailable, obtain owner acceptance of possible data loss first. Roll forward with a reviewed fix. An application rollback changes the running image without reverting the database schema. Select the last compatible Web and API deployments, review their config and run the smoke again. [Railway deployment actions](https://docs.railway.com/deployments/deployment-actions)
- **Future backup options.** If managed backups become available, configure retention and rehearse a restore before relying on them. An alternative is an encrypted logical PostgreSQL dump over a private connection, held separately with access controls. Restore into an isolated database and verify migrations, readiness, content and permissions. Before a real cutover, pause writes, preserve the existing volume, rotate session signing material and review restored credential revocations. [Backup options](https://railway.com/guides/postgres-backups-restores)
- **Secret rotation.** Updating `SESSION_SECRET` and redeploying API invalidates existing browser sessions. For `WEB_PROXY_SECRET`, coordinate both deployments in a maintenance window since session mutations fail while values differ. Reissue and revoke machine credentials through the administrator UI, then update the local MCP host. Never copy development keys to production.
- **Capacity and billing.** Check the dashboard for volume headroom, peak memory, usage credit and spending limits before each release. Sleeping services can delay the first request or cause transient 502 responses during wake-up. Check readiness and logs before retrying. If usage is exhausted, confirm the reset date or obtain approval for a plan change. [Current plans](https://docs.railway.com/pricing)
