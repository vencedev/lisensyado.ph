# User Profiles Module

**Status:** Proposed boundary; detailed behavior not yet approved.

## Purpose and ownership

User profile and user lifecycle data independent of credential mechanics.

## Proposed dependencies

Auth.

Dependencies are through public module interfaces, not private repositories/entities.

## Initial capabilities

- profile read/update
- account status and profile lifecycle
- user-facing preferences when not owned elsewhere

## Boundary rules

- Auth owns credential secrets and sessions.
- Do not assume a user has exactly one organization or role.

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

- [ ] Profile fields and verification semantics
- [ ] Account deletion/export policy
- [ ] User uniqueness and lifecycle rules

## Implementation notes

Do not treat this document as a complete PRD or schema. Update it when decisions are approved, and link the relevant ADR and feature specs.
