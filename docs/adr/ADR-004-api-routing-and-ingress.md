# ADR-004 - Single public origin, unversioned `/api/*` namespace

**Status:** Accepted  
**Date:** 2026-12-07

## Context

Browser sessions are simpler when the frontend and API share the same public origin. The MVP has no need to support multiple incompatible API versions concurrently.

## Decision

Expose browser REST endpoints at `/api/*` on the Next.js public hostname; rewrite the same path to private NestJS. Do **not** include `/v1` and do not enable route versioning. Only web is publicly accessible on Railway. Verify cookies, proxy headers, CSRF and SSR auth forwarding in M0.

## Consequences

Proxy correctness is a dependency that must be tested before implementing the admin UI. When an incompatible contract change needs overlapping client support, record an API versioning ADR and introduce explicit versions as a migration, not an unannounced break.

The API-local readiness probe lives outside this namespace. [ADR-009](ADR-009-private-readiness.md)
