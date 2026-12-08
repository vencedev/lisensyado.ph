# Courses and Enrollment Module

**Status:** Proposed boundary; detailed behavior not yet approved.

## Purpose and ownership

**Program** (`Program → Subject → Course`) taxonomy, **Reviewee** program registrations, course publishing lifecycle, and enrollment rules.

## Proposed dependencies

Organizations, Content, Payments (through entitlement contract if needed).

Dependencies are through public module interfaces, not private repositories/entities.

## Initial capabilities

- course create/update/publish/archive
- course listing and detail
- enrollment lifecycle

## Boundary rules

- Do not own lesson/question internals.
- Do not infer paid access from client state.
- Use Content public interface for published content summaries.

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

- [x] Course visibility and catalog rules: `Program → Subject → Course` in `Courses`; flagged free-preview lessons, **Practice**, and **Flashcards** accessible without **Subscription**
- [x] Enrollment eligibility and capacity: Multi-**Program** registration per **Reviewee**; full access gated by `Payments` entitlement
- [ ] Instructor/owner permissions
- [x] Paid/free entitlement policy: Per-**Program** **Subscription** with flagged free-preview items

## Implementation notes

Do not treat this document as a complete PRD or schema. Update it when decisions are approved, and link the relevant ADR and feature specs.
