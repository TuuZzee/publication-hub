# ADR-006 - Independent portfolio-derived design tokens and shadcn/ui

**Status:** Accepted  
**Date:** 2026-12-07

## Context

The new project's UI should feel related to the existing portfolio, without requiring imports, builds or runtime dependencies between repositories.

## Decision

Use Tailwind CSS 4 and shadcn/ui in Next.js. Locally define light/dark semantic tokens based on the portfolio's verified CSS colors. Keep typography restrained, generous spacing, subtle borders and accessible focus states. Public pages should remain editorial; admin screens can use conventional shadcn forms/tables/dialogs. Do not copy private content or link the runtime to the portfolio repository.

## Consequences

Design-token parity is maintained manually and verified with screenshots/contrast checks; the applications remain independently deployable.

Source: https://github.com/TuuZzee/portfolio/blob/main/src/styles/global.css
