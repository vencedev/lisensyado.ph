# Payments and Subscriptions Module

**Status:** Active boundary (see `ADR-006`).

## Purpose and ownership

Per-**Program** **Subscriptions**, static QR payment instructions, in-app **Support Chat**, **Payment Proof** verification, **Admin** approval, and a provider-agnostic entitlement interface ready for future automated payment providers.

## Proposed dependencies

Users, Organizations, Courses.

Dependencies are through public module interfaces, not private repositories/entities.

## Initial capabilities

- plan/catalog management
- subscription lifecycle
- invoice/payment state
- provider webhook ingestion
- entitlement publication

## Boundary rules

- Verify webhook signatures when automated PSPs are introduced.
- Handle duplicate/out-of-order approval or provider events idempotently.
- Do not let browser state or unverified uploads establish paid status; **Admin** approval (or verified PSP webhook later) is required.
- Other modules consume public entitlement contracts (`hasActiveEntitlement(userId, programId)`).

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

- [x] Payment provider: Manual static QR + **Support Chat** **Payment Proof** + **Admin** approval initially (`ADR-006`); automated PSP (e.g., PayMongo) additive later
- [ ] Currency/tax/receipt rules (PHP primary)
- [ ] Trial/refund/cancellation policy
- [x] Individual vs organization billing: Individual **Reviewee** per-**Program** **Subscription** first; **Review Center** billing optional later
- [ ] Entitlement grace period

## Implementation notes

Do not treat this document as a complete PRD or schema. Update it when decisions are approved, and link the relevant ADR and feature specs.
