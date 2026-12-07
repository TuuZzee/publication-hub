# ADR-002 - PostgreSQL and Drizzle, schema owned by API

**Status:** Accepted  
**Date:** 2026-12-07

## Context

The service needs durable posts, administrator identity, browser sessions and restricted machine keys. SQL constraints and migrations are useful showcase capabilities.

## Decision

Use PostgreSQL and Drizzle ORM/Kit with explicit versioned migration files inside `apps/api`. Enforce unique post slugs and transactionally correct publish/unpublish transitions. Use isolated, migrated databases for integration tests. Run migrations as a controlled operation rather than during every API process startup.

## Consequences

Local development needs PostgreSQL (Docker Compose). The API data model is not exported as a shared application contract; Zod DTOs are shared separately.
