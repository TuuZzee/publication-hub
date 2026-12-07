# ADR-003 - Server-side admin sessions and separate scoped MCP keys

**Status:** Accepted  
**Date:** 2026-12-07

## Context

The MVP has one browser administrator and a local non-browser MCP process. They have different permissions and security profiles.

## Decision

Use PostgreSQL-backed `express-session` sessions for the browser admin, with secure HttpOnly cookies, Argon2id password verification, CSRF/origin safeguards and server-side revocation. MCP uses a separately provisioned high-entropy bearer credential permitting **only** draft creation at `/api/integrations/drafts`. No JWT access/refresh tokens in MVP.

## Consequences

Cookie/reverse-proxy behavior needs early integration tests. Machine credentials require issue/revoke tooling and secure local configuration. A switch to JWT/OIDC is deferred to a later ADR if a demonstrated client or deployment requirement warrants it.
