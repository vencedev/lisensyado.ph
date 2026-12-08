# Progress and Analytics Projection Module

**Status:** Proposed boundary; detailed behavior not yet approved.

## Purpose and ownership

Derived learning and performance summaries.

## Proposed dependencies

Learning, Examinations, Courses, Users.

Dependencies are through public module interfaces, not private repositories/entities.

## Initial capabilities

- progress projections
- dashboard aggregates
- analytics read models

## Boundary rules

- Derived data must be rebuildable from source records/events where feasible.
- Do not become source of truth for exam answers or learning activity.
- Document eventual consistency.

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

- [ ] Metrics and formulas
- [ ] Freshness/SLA expectations
- [ ] Rebuild and retention policy
- [ ] Privacy and analytics access

## Implementation notes

Do not treat this document as a complete PRD or schema. Update it when decisions are approved, and link the relevant ADR and feature specs.
