# Payments and Subscriptions Module

**Status:** Active boundary (see `ADR-006`).

## Purpose and ownership

Per-**Program** **Subscriptions**, Admin-managed HTTPS payment links or QR image instructions, in-app **Support Chat**, **Payment Proof** verification, **Admin** approval, and a provider-agnostic entitlement interface ready for future automated payment providers.

## Proposed dependencies

Users, Organizations, Courses.

Dependencies are through public module interfaces, not private repositories/entities.

## Initial capabilities

- plan/catalog management
- Admin creation of plans with a description and exactly one payment link or QR image; payment activation remains manually approved
- Admins can update an active plan or delete it from new offers. Deletion is a soft deactivation so existing subscriptions and Payment Proof records remain intact.
- Reviewees can preview a payment QR image inline or download it from the billing plan details.
- Plans support fixed-day or seasonal duration. Seasonal plans snapshot the Program's current Board Exam date when created and subscriptions end at the end of that date in Manila time; later schedule changes do not alter the saved plan date or existing subscriptions.
- subscription lifecycle
- Admin revocation of a Reviewee's currently active Subscriptions; revocation
  cancels entitlement while preserving payment and learning history
- Admins can manually grant an active Subscription Plan directly to a Reviewee.
  The Subscription starts immediately and uses that plan's duration; this does
  not create or approve a Payment Proof or record a payment.
- Permanent User deletion removes their Subscriptions and Payment Proof records
  and deletes Payment Proof images from object storage; it does not issue refunds
- invoice/payment state
- provider webhook ingestion
- entitlement publication

## Boundary rules

- Verify webhook signatures when automated PSPs are introduced.
- Handle duplicate/out-of-order approval or provider events idempotently.
- Do not let browser state or unverified uploads establish paid status; **Admin** approval (or verified PSP webhook later) is required.
- Other modules consume public entitlement contracts (`hasActiveEntitlement(userId, programId)`).

## Persistence and API

- Subscription plan details (Program, name, description, price, duration, and payment instructions) are persisted in PostgreSQL with Drizzle migrations.
- Admins can revoke all currently active Subscriptions for a User through
  `DELETE /admin/users/:userId/subscriptions`. This changes their status to
  `cancelled`; it does not delete Payment Proofs or automatically issue refunds.
- Admins can grant an active plan through
  `POST /admin/users/:userId/subscriptions` with a `planId`; only Reviewees may
  receive a grant.
- Permanent account deletion removes that User's Subscription and Payment Proof
  records, including the associated Payment Proof images.
- Public application interface: **TBD**.
- HTTP endpoints and OpenAPI schemas: define per feature specification.
- Admin-managed Payment QR uploads accept JPEG/PNG/WebP without an
  application-level size cap. User-submitted Payment Proofs remain limited to
  5 MB. Uploaded images are checked for matching metadata and signatures.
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
- [ ] Audit-event retention and admin visibility for Subscription revocations

## Implementation notes

Do not treat this document as a complete PRD or schema. Update it when decisions are approved, and link the relevant ADR and feature specs.
