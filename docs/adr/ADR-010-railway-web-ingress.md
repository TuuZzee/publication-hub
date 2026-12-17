# ADR-010 - Authenticate the Web-to-API HTTPS assertion

**Status:** Accepted. Initial hosted checks reported by the operator for PR-14

**Date:** 2026-12-16

## Context

Railway terminates TLS before the Web service. The same-origin Next.js rewrite carries browser requests to a private API with changing peer addresses. Session cookies require a verified HTTPS origin, and duplicate Authorization fields must be checked before the rewrite can normalize them.

## Decision

Run a small Node HTTP server in front of the existing production Next.js request handler. It checks header multiplicity and requires one `X-Forwarded-Proto: https` field before handing traffic to Next.js. The Web liveness probe can use HTTP. Web drops incoming forwarding and proof headers and attaches a shared private proof to API requests. API verifies the proof in constant time before session middleware, ignores incoming forwarding metadata, and restores only the verified HTTPS assertion. Express never grants trust based on a caller-provided IP or a private subnet. API still enforces origin, cookies, sessions, CSRF and credential scope. SSR reads existing sessions directly using the cookie.

The Web handler has a fixed per-process budget for login and machine draft creation. Existing API budgets continue independently.

## Consequences

Web and API need the same `WEB_PROXY_SECRET`. The public edge must enforce TLS and replace caller-supplied protocol metadata. Keep the API and database private and use no additional listeners or ingress routes that can directly reach the Web handler. The operator observed rejection of duplicate Authorization through public HTTPS and verified forwarding behavior with spoofing probes. These results cover the tested traffic and topology. Repeat the checks after edge, network, HTTP handling or topology changes. The aggregate budget shares capacity across callers and resets on deployment. [Deployment runbook](../deployment-railway.md)
