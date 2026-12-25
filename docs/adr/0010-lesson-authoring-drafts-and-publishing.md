# 0010: Stage Lesson Authoring in Drafts and Publish Explicitly

**Status:** Accepted
**Date:** 2026-12-25

## Context

Admins need to compose lessons visually without exposing
unfinished content to Reviewees. Lesson documents are stored in object storage,
while PostgreSQL owns lesson metadata and assessment records. Questions and
Flashcards are canonical records that can also appear in Program-wide pools, so
editing a lesson must not create a second assessment store or silently publish
partial edits.

## Decision

- Keep one editable draft per Lesson. PostgreSQL stores draft metadata and a
  monotonically increasing version; object storage stores the draft document.
- Require a per-Lesson editor lock with a ten-minute renewable expiry and
  optimistic version matching for draft writes.
- Stage metadata edits and JSON imports through the same draft lifecycle.
- Publish explicitly. A successful publish transaction updates lesson metadata,
  assessment links, and the published document pointer together. Reviewees
  continue to receive the previous published document until publication
  succeeds.
- Store Questions and Flashcards in their existing canonical tables. Use
  Lesson-to-assessment links to identify the items included in each published
  lesson; update matching source items idempotently by stable source identity.
- Store uploaded media as managed assets. Issue short-lived upload URLs, verify
  uploaded object metadata and content before publishing, and stream published
  assets through authenticated and entitlement-checked routes.

## Consequences

- A failed draft save or publish does not replace the currently published
  lesson.
- Lock expiry and version checks prevent stale editors from overwriting newer
  drafts, but do not provide simultaneous collaborative editing.
- Canonical assessment updates may affect other pools where those items are
  reused; authoring and publishing must make that shared-item effect explicit.
- Object storage cleanup is required when a draft is replaced, a publish
  succeeds, or a Lesson is deleted. Migration and deployment must preserve
  existing published lessons and their assessment availability.
