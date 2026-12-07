# ADR-001 - NestJS modular API as the single domain authority

**Status:** Accepted  
**Date:** 2026-12-07

## Context

The MVP has a Next.js browser frontend and a local MCP client, both of which need access to publishing operations. Duplicating persistence or publication rules across consumers introduces security and maintenance risks.

## Decision

Use one NestJS application on Node.js (Express adapter), organized into posts, auth, integrations and common infrastructure modules. The API owns business rules, validation, authorization and persistence. Both web and MCP call REST endpoints; neither accesses PostgreSQL directly. No independent workers or microservices in MVP.

## Consequences

There is some framework overhead for a small service, but the architecture demonstrates explicit boundaries and supports additional clients. Each endpoint, including MCP integration, must reuse the same domain service methods.
