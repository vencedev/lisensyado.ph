# Feature Specification: <feature name>

**Status:** Draft | Proposed | Approved | Implemented  
**Owner:** <product/engineering owner>  
**Last updated:** YYYY-MM-DD

## 1. User outcome
What user problem is solved? Which actor benefits?

## 2. Context and evidence
Observed workflow, user evidence, source material, and known limitations. Separate facts from assumptions.

## 3. Scope
### In scope
- TBD

### Out of scope
- TBD

## 4. User flows
Describe the primary flow and important alternate/failure flows.

## 5. Acceptance criteria
Use observable, testable statements. Avoid vague words such as seamless, fast, or secure without measurable meaning.

## 6. Module ownership
- Owning module:
- Consuming modules:
- Public interfaces/events:

## 7. API contract
Link OpenAPI operation(s), request/response schema, errors, auth, pagination, idempotency, and rate-limit policy.

## 8. Data and consistency
- Durable records:
- Invariants/constraints:
- Transaction boundary:
- Eventual consistency:
- Retention/deletion:

## 9. Redis and background jobs
State explicitly whether Redis is needed and why. Specify key format, TTL, invalidation, and failure behavior. For jobs specify payload version, idempotency, retries, timeout, and recovery. If not needed, say "Not required".

## 10. Security and privacy
Authentication, authorization, tenant scope, abuse cases, sensitive data, audit, and threat considerations.

## 11. UX states
Loading, empty, error, success, offline/retry, permission denied, and accessibility.

## 12. Observability
Logs, metrics, alerts, and operational signals.

## 13. Test plan
Unit, integration, contract, E2E, authorization, concurrency, migration, and failure tests as relevant.

## 14. Risks and open decisions
List each decision, owner, and due date. Do not silently assume answers.

## 15. Release and rollback
Migration order, feature flag, deployment dependencies, monitoring, and rollback plan.
