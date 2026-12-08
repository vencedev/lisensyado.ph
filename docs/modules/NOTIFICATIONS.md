# Notifications Module

**Status:** Proposed boundary; detailed behavior not yet approved.

## Purpose and ownership

Notification preferences, durable notification records, delivery attempts, and channels.

## Proposed dependencies

Users, Organizations.

Dependencies are through public module interfaces, not private repositories/entities.

## Initial capabilities

- notification record creation
- delivery orchestration
- retry/failure handling
- preference management

## Boundary rules

- Business modules emit events or call public notification interface.
- Jobs must be retry-safe and idempotent.
- Do not make delivery success a prerequisite for core business transaction unless explicitly required.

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

- [ ] Channels (email/SMS/push/in-app)
- [ ] Provider choices
- [ ] Consent and preference policy
- [ ] Retention and delivery SLA

## Implementation notes

Do not treat this document as a complete PRD or schema. Update it when decisions are approved, and link the relevant ADR and feature specs.
