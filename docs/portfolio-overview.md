# Publishing Hub · Engineering overview

[Live reader](https://web-production-6afe6e31.up.railway.app) · [Local setup](../README.md#quick-start) · [Architecture diagram](technical-design.md#2-topology-and-request-paths)

A writer can draft Markdown by hand or accept a draft from a local assistant. Only the administrator can publish it. Keeping that decision with one person makes the project small enough to examine how browser sessions, machine credentials and public reads interact.

## Three engineering decisions

**Make publication a database decision.** The Next.js reader renders published posts on the server. NestJS filters public queries and gives a draft the same response as a missing article. Fresh requests bypass caches, trading extra reads for immediate visibility changes. A row lock and the editor’s last-seen timestamp prevent a stale tab from overwriting a newer revision. [Post repository](../apps/api/src/posts/posts.repository.ts) · [Editor](../apps/web/src/components/admin/post-editor.tsx)

**Keep two ways to write.** A browser uses an HTTP-only session cookie, a fixed origin and CSRF tokens. The local stdio MCP server uses published REST reads and can send a scoped Bearer credential to one draft endpoint. PostgreSQL stores the credential hash and checks revocation, expiry and the attempt budget. A machine draft still needs human review. [MCP client](../apps/mcp/src/api-client.ts) · [Credential repository](../apps/api/src/integrations/api-credentials.repository.ts)

**Use one public origin.** Railway terminates HTTPS at the edge. Web serves React pages and proxies API calls privately to NestJS. Web checks headers before the rewrite and authenticates its HTTPS assertion to API. This keeps cookies on one origin but requires rechecking forwarding behavior when the edge changes. Shared Zod contracts validate payloads across TypeScript packages. [Ingress decision](adr/ADR-010-railway-web-ingress.md) · [Contracts](../packages/contracts/src/)

Vitest covers domain logic, PostgreSQL integration tests exercise transactions and sessions, and Playwright covers browser flows, accessibility and MCP. Releases are manual after CI. The deployed database is disposable until backup and recovery are established. [Verification results](release-security-review.md) · [Operations](deployment-railway.md)

## Local demonstration

Use the [quick start](../README.md#quick-start) with sample data and a local administrator. The live reader is available for public browsing. Run all writes locally.

1. Open **Notes from the fictional Lantern Market** and show the rendered Markdown.
2. Sign in, create and preview a fictional draft, then check its URL in a separate anonymous window. Publish, refresh that URL, unpublish and refresh again to see the 404.
3. Switch between English and Korean and change the theme. The article text stays in its original language.
4. Issue a disposable credential in **Integrations**. Configure the [local MCP host](development.md#local-publishing-hub-mcp-server) privately, restart it and call `create_draft` with a unique slug. Find the draft in **Manage posts**.
5. Revoke the key and retry with a fresh slug. Verify `INVALID_API_KEY` and a successful `list_posts` call. Remove the disposable local drafts and credential file.

## Local screenshots

These Chromium captures use fictional browser-test fixtures. When refreshing them, check that the account menu is closed and no personal data, tokens, browser chrome or private content are visible.

![Public reader listing two fictional articles](screenshots/reader.png)

![Administrator list showing one draft and two published articles](screenshots/administrator.png)
