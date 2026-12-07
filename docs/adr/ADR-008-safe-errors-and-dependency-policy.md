# ADR-008 - Shared machine-readable errors and 72-hour dependency age

**Status:** Accepted  
**Date:** 2026-12-07

## Context

Two client types need predictable error semantics and the project should reduce exposure to newly published compromised npm releases.

## Decision

Share a stable `ApiErrorCode` union and error envelope schema in `packages/contracts`. The NestJS global exception filter always returns a sanitized `{ error: { code, message, requestId } }` shape with optional safe validation issues. Web displays bilingual code-based messages; MCP preserves machine-readable codes without leaking raw exceptions. Configure pnpm `minimumReleaseAge: 4320`, `minimumReleaseAgeStrict: true`, `minimumReleaseAgeIgnoreMissingTime: false`, `trustLockfile: false`; pin compatible stable versions and use frozen lockfiles in CI. Do not silently exempt package releases.

## Consequences

Some dependencies may require waiting for a sufficiently old compatible release. Centralized error mapping adds modest setup but removes ad-hoc HTTP/client parsing. A dependency audit and independent review remain necessary.

Reference: https://pnpm.io/settings
