# Release security review

Reviewed 17 December 2026 against PR-14 (`d0814d2`) and the PR-15 documentation changes. This review covers the local checkout, locally reachable Git objects and locally built artifacts. Hosted observations come from the [operator’s acceptance record](deployment-railway.md#verification-status).

## Findings

| Classification                 | Evidence and action                                                                                                                                                                                                                                                                                                   |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Blocking                       | No confirmed leaked credential or release-blocking application defect surfaced in the checks below. Stop publication if a suspected credential appears during final review. Revoke or rotate it and assess history and artifact exposure before proceeding.                                                           |
| Requires operator verification | The [MIT License](../LICENSE) covers the project. Confirm rights to article text, branding, portfolio-derived tokens, UI code and screenshots. Review GitHub settings, remote-only refs, archived logs and artifacts separately.                                                                                      |
| Accepted limitation            | The current hosted database has persistent storage and no backups. The owner accepts possible loss of disposable demo data for now. Web limits aggregate traffic per process. The API login limit groups requests by immediate peer, so browsers can share a budget. Revalidate header handling when ingress changes. |
| Non-blocking                   | The client contains the variable name `PH_MCP_API_KEY` in localized setup examples with a placeholder. The credential itself is revealed to an authenticated administrator at issuance. Keep that dialog out of screenshots and recordings.                                                                           |

## What was checked

- **Source and history.** Inspected tracked paths, ignored outputs and 504 distinct blobs across 36 locally reachable commits. Pattern checks covered common token formats, private keys, credential assignments, database URLs, personal paths and email addresses. Checked commit messages for credential indicators. Matches included local Compose defaults, deliberately invalid fixtures, generated test credentials and environment references. Pattern scans can miss arbitrary or encoded values.
- **Generated files.** Local `.env`, compiled output, caches and test reports were ignored. The tracked `.env.example` uses local defaults and an empty signing secret. Files named `*.env` such as the MCP key file can escape the `.env*` Git rule. Keep them outside the checkout. Reviewed both new screenshots from local fictional fixtures.
- **Browser boundary.** Checked the fresh build’s static JavaScript and generated app HTML plus rendered reader and administrator pages for internal origins, database URLs and secret markers. No private origin or usable token surfaced. Server code selects a single cookie for private SSR reads. [Server fetch](../apps/web/src/lib/server-api.ts) · [Setup examples](../apps/web/src/i18n/integration-messages.ts)
- **Access and logs.** Reviewed secure host-only session cookies, origin and CSRF enforcement, published-only queries, credential hashing, expiry and revocation. Machine writes are draft-only. Structured request logging uses a route template, timing, request ID and bounded client label. Database events use operation names and timing. The reviewed loggers omit bodies, raw headers and SQL values. [Session protection](../apps/api/src/session/protection.ts) · [Credential checks](../apps/api/src/integrations/api-credentials.repository.ts) · [Logging](../apps/api/src/observability/)
- **Supply chain.** Direct external dependencies use exact versions. The frozen install enforced the strict 4,320-minute age policy, including transitive dependencies. The build allowlist pins esbuild, Parcel Watcher and SWC and denies Scarf. The PR workflow pins actions by SHA, requests read-only contents access and runs checks, integration tests and Chromium independently of Railway. [Workspace policy](../pnpm-workspace.yaml) · [CI](../.github/workflows/check.yml)
- **Rights.** The UI uses system fonts and local styling. The baseline tracked tree contained no image or font files identified by the scan. Installed package metadata includes MIT, Apache, BSD, MPL, LGPL and CC BY terms. Review notices for redistributed artifacts, including libvips, Lightning CSS and caniuse-lite. `busboy` and `streamsearch` include separate license files. This inventory covers the local platform. [Design provenance](adr/ADR-006-visual-design.md)

## Reproduction record

A fresh `git archive` export used Node 26.14.0, pnpm 12.26.0 and the existing package store without the checkout’s environment files. The API origin and dedicated test URL matched CI. [Verification commands](../README.md#verification)

| Local check                                                           | Result                                                                           |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile` and `pnpm check`                     | Passed formatting, lint, types, 206 Vitest tests, 4 deployment checks and builds |
| `pnpm audit:deps`                                                     | No known advisories reported at review time                                      |
| Compose `db-test`, `pnpm db:migrate:test` and `pnpm test:integration` | Migration succeeded and 56 tests passed                                          |
| `pnpm test:e2e`                                                       | 48 Chromium tests passed                                                         |
| Both production Dockerfiles                                           | Built locally with `http://api:4000` as the Web build origin                     |
| OpenAPI export                                                        | Parsed OpenAPI 3.1.0 with 13 paths                                               |

The export verifies tracked source without a remote clone. Hosted CI for this revision, live traffic, provider settings and restore procedures were outside this local run.
