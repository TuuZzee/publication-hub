# ADR-009 - Keep database readiness on the API's loopback interface

**Status:** Accepted  
**Date:** 2026-12-09

## Context

Next.js rewrites the entire `/api/*` namespace to NestJS. Requests forwarded locally can arrive from a loopback socket. Database readiness needs a separate access boundary from public liveness.

## Decision

Keep liveness public at `GET /api/health/live`. Expose database readiness at `GET /internal/health/ready`, outside the Next.js rewrite. Accept only a direct loopback socket peer and reject requests carrying `Forwarded` or `X-Forwarded-*` headers. Return 404 to denied callers and use the existing safe error envelope for a database outage. Exclude the probe from the API specification.

## Consequences

Use a probe inside the API host or container network namespace. Keep the API service private and leave this path out of public proxies. M4 will verify which Railway probe mechanism can run in the API namespace, along with the public/private network boundary. The public web origin can continue to use liveness as a lightweight availability signal.
