# Task Completion Checklist

## Scope
- [ ] User outcome and acceptance criteria addressed.
- [ ] Changes stayed within approved scope.
- [ ] Relevant `AGENTS.md`, module specs, feature specs, and ADRs followed.

## Architecture
- [ ] Module ownership respected.
- [ ] No private cross-module imports.
- [ ] PostgreSQL remains source of truth for durable business state.
- [ ] Redis use is justified, namespaced, bounded, and failure-tolerant.
- [ ] Jobs are retry-safe/idempotent where required.
- [ ] API contract and generated types are synchronized.

## Security and data
- [ ] Authentication and authorization enforced server-side.
- [ ] Tenant/resource scope verified.
- [ ] Inputs validated.
- [ ] Sensitive values excluded from logs.
- [ ] Critical writes use appropriate transaction/constraint/idempotency protection.
- [ ] Migration and retention implications considered.

## Quality
- [ ] Tests added/updated.
- [ ] Lint and typecheck run.
- [ ] Relevant integration/contract/E2E tests run.
- [ ] Build run where appropriate.
- [ ] Accessibility and UX states considered for frontend changes.

## Delivery
- [ ] Docs/specs/ADRs updated.
- [ ] Deployment/environment steps documented.
- [ ] Actual command results reported.
- [ ] Unrun tests and known gaps disclosed.
