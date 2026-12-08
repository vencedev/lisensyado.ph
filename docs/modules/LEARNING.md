# Learning Activity Module

**Status:** Proposed boundary; detailed behavior not yet approved.

## Purpose and ownership

Self-paced learning interactions such as lesson completion, flashcard activity, and practice activity.

## Proposed dependencies

Users, Courses, Content.

Dependencies are through public module interfaces, not private repositories/entities.

## Initial capabilities

- lesson activity
- flashcard review activity
- practice activity if not a formal exam
- learning event emission

## Boundary rules

- Do not own formal exam attempts or authoritative scores.
- Persist durable activity in PostgreSQL; Redis may accelerate ephemeral state.

## Persistence and API

- Database schema: **TBD**. Do not invent migrations or tables without a feature/data specification.
- Public application interface: **TBD**.
- HTTP endpoints and OpenAPI schemas: define per feature specification.
- Events/jobs: define names, payload versions, idempotency, and retry policy before implementation.

## Security and tenancy

- Authentication and authorization requirements must be specified per operation.
- Verify tenant/resource scope on the server.
- Minimize sensitive data in logs and job payloads.
- Define audit requirements for privileged or irreversible actions.

## Tests

At minimum, add unit tests for domain rules and integration tests for persistence and public interfaces. Add authorization, tenant-isolation, idempotency, concurrency, and failure/retry tests wherever the capability requires them.

## Open decisions

- [ ] Completion semantics
- [x] Flashcard scheduling algorithm: Lightweight spaced-repetition ratings (*Again / Hard / Good / Easy*) persisted in PostgreSQL
- [x] Offline behavior and synchronization: Online-first in v1 (offline sync deferred)
- [x] Practice-vs-exam boundary: Untimed **Practice** and **Flashcards** (with free-preview flags) live in `Learning`; timed **Formal Exams** live in `Examinations`

## Implementation notes

Do not treat this document as a complete PRD or schema. Update it when decisions are approved, and link the relevant ADR and feature specs.
