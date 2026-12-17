# Publishing Hub · Engineering overview

[Live reader](https://web-production-6afe6e31.up.railway.app) · [Local setup](../README.md#quick-start) · [Architecture diagram](technical-design.md#2-topology-and-request-paths)

Publishing Hub gives one writer a Markdown editor and a way to review drafts submitted by a local AI assistant. Only the administrator can publish.

## Engineering decisions

- **Publication visibility.** NestJS returns the same 404 for drafts and missing articles. Uncached reads cost a database query but reflect unpublishing immediately. A PostgreSQL row lock and revision check prevent stale edits. [Repository](../apps/api/src/posts/posts.repository.ts) · [Editor](../apps/web/src/components/admin/post-editor.tsx)
- **Delegated drafting.** Browser writes use sessions and CSRF protection. A local stdio MCP server reads public posts and submits drafts with a revocable key. PostgreSQL stores its hash and enforces expiry and write limits. [MCP client](../apps/mcp/src/api-client.ts) · [Credential checks](../apps/api/src/integrations/api-credentials.repository.ts)
- **One public origin.** Next.js serves React pages and routes API requests privately. Web validates forwarding headers and authenticates its HTTPS assertion to NestJS. Edge changes require revalidation. Shared Zod schemas keep clients aligned. [Ingress decision](adr/ADR-010-railway-web-ingress.md) · [Contracts](../packages/contracts/src/)

Vitest, PostgreSQL integration tests and Playwright cover domain rules, browser accessibility and MCP. Deployment is manual after CI. [Verification](release-security-review.md) · [Operations](deployment-railway.md)

## Local demonstration

Follow the [quick start](../README.md#quick-start), seed the local database and [create a local administrator](development.md#administrator-api-and-local-data).

1. Open **Notes from the fictional Lantern Market** and show the rendered Markdown.
2. Sign in, create and preview a fictional draft, then check its URL in a separate anonymous window. Publish, refresh that URL, unpublish and refresh again to see the 404.
3. Switch between English and Korean and change the theme. The article text stays in its original language.
4. Issue a disposable credential in **Integrations**. Configure the [local MCP host](development.md#local-publishing-hub-mcp-server) privately, restart it and call `create_draft` with a unique slug. Find the draft in **Manage posts**.
5. Revoke the key and retry with a fresh slug. Verify `INVALID_API_KEY` and a successful `list_posts` call. Remove the disposable local drafts and credential file.

## Local screenshots

These Chromium captures use fictional browser-test fixtures. When refreshing them, check that the account menu is closed and no personal data, tokens, browser chrome or private content are visible.

![Public reader listing two fictional articles](screenshots/reader.png)

![Administrator list showing one draft and two published articles](screenshots/administrator.png)
