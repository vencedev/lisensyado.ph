# Examinations Module

**Status:** Proposed boundary; detailed behavior not yet approved.

## Purpose and ownership

Formal exam attempts, answer persistence, deadlines, submission, and scoring.

## Proposed dependencies

Users, Courses, Content, Organizations.

Dependencies are through public module interfaces, not private repositories/entities.

## Initial capabilities

- assessment availability
- attempt creation and state transitions
- answer save
- submit/expire
- scoring and result publication

## Boundary rules

- PostgreSQL owns attempt truth.
- Use transactions, constraints, and idempotency for critical writes.
- Client clock and Redis lock are not authoritative.
- Define immutable or versioned assessment snapshot semantics.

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

- [ ] Attempt state machine and allowed transitions
- [x] Timing/grace rules: Server-enforced deadline (`startedAt + duration` + short network grace) with auto-expiry
- [x] Scoring rules and partial credit: 1 point per item, no negative marking, no partial credit, with overall and per-**Subject** breakdowns
- [x] Retake policy: Unlimited retakes as new attempts for subscribed **Reviewees**
- [x] Question randomization and snapshot rules: Immutable question version snapshot at attempt start
- [ ] Manual review/appeals

## Implementation notes

Do not treat this document as a complete PRD or schema. Update it when decisions are approved, and link the relevant ADR and feature specs.
