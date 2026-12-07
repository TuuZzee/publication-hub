# ADR-007 - No-store reads for immediate publication visibility

**Status:** Accepted  
**Date:** 2026-12-07

## Context

Published content must become hidden on the next fresh public request after unpublishing. An MVP does not justify cache invalidation infrastructure.

## Decision

Use `Cache-Control: no-store` on post API reads, auth/session responses and dynamic/no-store Next.js rendering for post/public/admin views. No CDN caching, Redis or event-driven cache invalidation during MVP. Public reads must always enforce `status='published'` in the API repository query.

## Consequences

This sacrifices some performance in exchange for simple, observable correctness. Add caching only with a clear invalidation design and tests for unpublishing.
