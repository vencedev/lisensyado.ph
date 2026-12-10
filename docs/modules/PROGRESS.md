# Progress and Analytics Projection Module

**Status:** Proposed boundary; Program Leaderboards behavior is approved in
the [feature specification](../specifications/features/FEAT-progress-program-leaderboards.md).

## Purpose and ownership

Derived learning and performance summaries.

## Proposed dependencies

Learning, Examinations, Courses, Users.

Dependencies are through public module interfaces, not private repositories/entities.

## Initial capabilities

- progress projections
- dashboard aggregates
- analytics read models
- Program-season leaderboard projections

## Boundary rules

- Derived data must be rebuildable from source records/events where feasible.
- Do not become source of truth for exam answers or learning activity.
- Document eventual consistency.

## Persistence and API

- Database schema is defined per approved feature specification; the
  leaderboard season schema is in `apps/api/src/db/schema.ts`.
- Public application interfaces and HTTP endpoints are defined per feature
  specification and exported through the owning module.
- OpenAPI schemas are generated from NestJS and stored in
  `packages/api-contract/openapi.json`.
- Events/jobs: define names, payload versions, idempotency, and retry policy before implementation.

## Security and tenancy

- Authentication and authorization requirements must be specified per operation.
- Verify tenant/resource scope on the server.
- Minimize sensitive data in logs and job payloads.
- Define audit requirements for privileged or irreversible actions.

## Tests

At minimum, add unit tests for domain rules and integration tests for persistence and public interfaces. Add authorization, tenant-isolation, idempotency, concurrency, and failure/retry tests wherever the capability requires them.

## Open decisions

- [x] Program Leaderboard metrics and formulas — defined in the approved
  feature specification.
- [ ] Freshness/SLA expectations
- [ ] Rebuild and retention policy
- [x] Program Leaderboard privacy and access — defined in the approved
  feature specification.

## Implementation notes

Do not treat this document as a complete PRD or schema. Update it when decisions are approved, and link the relevant ADR and feature specs.
