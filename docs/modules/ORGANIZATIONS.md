# Organizations and Tenancy Module

**Status:** Proposed boundary; detailed behavior not yet approved.

## Purpose and ownership

Organizations, memberships, invitations, and tenant policy.

## Proposed dependencies

Users, Auth.

Dependencies are through public module interfaces, not private repositories/entities.

## Initial capabilities

- organization lifecycle
- membership management
- invitation workflow if approved
- tenant-scoped authorization policy

## Boundary rules

- Tenant scope must be verified server-side.
- Do not trust organization IDs supplied by the client.
- Other modules call public interfaces rather than reading membership tables.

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

- [ ] Single-tenant vs multi-tenant rules
- [ ] Review Center-specific role model and permission granularity. Platform
  staff roles are global and are defined in
  [Platform Staff Portals](../specifications/features/FEAT-platform-staff-portals.md);
  they do not establish Review Center roles.
- [ ] Ownership transfer and organization deletion

## Implementation notes

Do not treat this document as a complete PRD or schema. Update it when decisions are approved, and link the relevant ADR and feature specs.
