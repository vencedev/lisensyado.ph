# Authentication and Identity Module

**Status:** Proposed boundary; detailed behavior not yet approved.

## Purpose and ownership

Credentials, sessions/tokens, OAuth identity linkage, authentication lifecycle.

## Proposed dependencies

Users, Organizations (authorization context only).

Dependencies are through public module interfaces, not private repositories/entities.

## Initial capabilities

- credential storage and verification
- session/token lifecycle
- OAuth provider callback handling
- account recovery and verification (if approved)

## Boundary rules

- Never expose credential/session internals to other modules.
- Do not use profile records as an authentication source of truth.
- Rate-limit sensitive authentication flows.

## Persistence and API

- PostgreSQL stores credentials and sessions; Redis session entries are a
  bounded cache, not the authentication source of truth.
- The session guard resolves a current `UserSummary` through the public
  `UsersService` interface. `GET /auth/me` resolves the public profile,
  including its time-limited avatar URL.
- Registration and login responses use `AuthUserDto`; profile fields in the
  contract are maintained in NestJS OpenAPI and generated web types.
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

- [ ] Authentication mechanism and session strategy
- [ ] Supported OAuth providers
- [ ] MFA and account recovery requirements
- [ ] Session revocation and device policy

## Implementation notes

The Users profile controller is composed in `AuthModule` so it can reuse the
session guard without a module cycle; profile persistence remains owned by
`UsersService`. Do not treat this document as a complete PRD or schema. Update
it when decisions are approved, and link relevant ADRs and feature specs.
