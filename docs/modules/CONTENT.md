# Learning Content Module

**Status:** Proposed boundary; detailed behavior not yet approved.

## Purpose and ownership

Subjects, lessons, questions, assessment content, media metadata, and content versioning.

## Proposed dependencies

Organizations, Users.

Dependencies are through public module interfaces, not private repositories/entities.

## Initial capabilities

- content authoring and publishing
- question/lesson lifecycle
- media metadata and references
- versioning and revision workflow

## Math formatting

Store mathematical expressions as LaTeX in content strings, using `\(...\)`
for inline math and `\[...\]` for display math. The web client renders these
delimiters consistently wherever authored content appears, including lessons,
questions, answers, formal exams, program descriptions, and flashcards. Ordinary
text remains plain text.

## Boundary rules

- Examinations consumes approved assessment snapshots/public representations.
- Do not store attempt answers or scoring outcomes.
- Validate uploaded file metadata and access.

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

- [x] Content schema and supported question types: Single-Choice MCQ and Numerical (with tolerance)
- [x] Versioning and edit-after-publish policy: Immutable published versions (edits create a new version so **Formal Exam** snapshots remain intact)
- [x] Media storage/provider: S3-compatible object storage (Cloudflare R2 / local dev adapter) via presigned URLs
- [ ] Review/approval workflow

## Implementation notes

Do not treat this document as a complete PRD or schema. Update it when decisions are approved, and link the relevant ADR and feature specs.
