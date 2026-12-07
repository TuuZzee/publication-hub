# ADR-005 - Browser-only English/Korean UI localization, no locale routes

**Status:** Accepted  
**Date:** 2026-12-07

## Context

The MVP needs English/Korean administrative and public UI but does not need independently indexed language routes or content translations.

## Decision

Use `next-intl` client provider with `en`/`ko` dictionaries and unchanged Next.js route paths. Initial server and hydration UI is English; after mounting, select saved manual preference, otherwise browser preferences (`navigator.languages`/`navigator.language`), otherwise English. Persist manual language choice locally. Keep `document.documentElement.lang` in sync and translate stable API error codes in the client. No Next.js locale proxy or `[locale]` routes. Posts retain one authored language.

## Consequences

Korean users may briefly see the English interface before browser detection takes effect. Crawlers see initial English UI, and there are no separate localized SEO URLs. This is accepted for MVP; revisit when localization of first paint/content becomes a product need.
