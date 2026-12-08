# Development Workflow

**Status:** Proposed baseline.

## Branching

Use short-lived feature branches from protected `main`. Add a `develop` branch only if release cadence or team size justifies it. Require review and CI before merging.

## Feature lifecycle

1. Discovery: user problem, actors, workflow, non-goals, assumptions.
2. Specification: acceptance criteria, module ownership, data/security implications.
3. Contract: OpenAPI route/schema/errors/auth/idempotency.
4. Parallel implementation: frontend and backend work against the reviewed contract.
5. Integration: real API, migrations, queues, and failure behavior.
6. Verification: tests, lint, typecheck, build, security checks.
7. Release: migration plan, environment configuration, monitoring, rollback.

## Pull request expectations

- Explain behavior and scope.
- Link feature spec and ADRs.
- Include screenshots or API examples where useful.
- Include tests and migration notes.
- Identify breaking contract changes.
- Report validation commands and results.

## Definition of Ready

- User outcome and acceptance criteria are understandable.
- Owner module and dependencies are identified.
- Authorization/tenant implications are described.
- API contract is agreed if frontend/backend integration is involved.
- Unknowns are resolved or explicitly marked as non-blocking.

## Definition of Done

- Acceptance criteria pass.
- Relevant tests, lint, typecheck, and build pass.
- OpenAPI and generated types are current.
- Migrations are reviewed and safe to deploy.
- Logs/metrics and failure handling are adequate for the risk.
- Documentation and operational steps are updated.
- No known critical security or data-integrity gaps remain.

## Delivery sequence (proposed)

Foundation and CI → identity/tenancy → courses/content → learning interactions → examinations → progress → payments → notifications → production hardening.

Sequence may change based on validated product priorities.
