# AI Execution Protocol

## Operating principle

Use the smallest relevant context set. A very large context window is a capacity, not a substitute for explicit scope, verified repository state, or tests.

## Required sequence

### 1. Orient
- Read root `AGENTS.md`.
- Inspect `git status`, repository tree, package manager, scripts, runtime versions, and relevant code.
- Read applicable nested `AGENTS.md`.
- Locate relevant module specs, feature specs, API contracts, and ADRs.
- Identify whether the repository differs from these documents.

### 2. Classify
Classify the request as:
- explanation/research,
- documentation/specification,
- implementation,
- refactor,
- migration,
- security-sensitive change,
- deployment/operations.

Identify affected apps/modules, data, API, Redis/queues, security, and deployment.

### 3. Resolve uncertainty
- Separate verified facts, assumptions, and open decisions.
- Do not invent product rules, endpoint contracts, schemas, role permissions, or provider configuration.
- If a missing decision materially changes implementation, ask one concise blocking question.
- If non-blocking, choose the least irreversible option and document the assumption.

### 4. Plan
For non-trivial tasks, provide:
- intended outcome,
- files/modules likely affected,
- implementation steps,
- tests/validation,
- risks and migration/deployment impact.

Do not begin a broad refactor without approval.

### 5. Implement
- Make the smallest coherent change.
- Follow module ownership and public interfaces.
- Update tests and contracts alongside code.
- Avoid unrelated formatting churn and dependency additions.
- Do not bypass failing tests by weakening assertions or deleting coverage.

### 6. Verify
Run relevant repository scripts. Prefer, where present:
- format/lint,
- typecheck,
- unit tests,
- integration/contract tests,
- build,
- migration validation,
- security/dependency checks.

Never report a command as passed unless it was actually executed successfully. Distinguish "not run", "blocked", and "failed".

### 7. Report
Summarize changes, tests, results, assumptions, known gaps, and operational steps. Link updated specs/ADRs.

## Context loading recipes

- UI-only task: root instructions + web instructions + relevant feature spec.
- API task: root + API instructions + owning module spec + API contract.
- Full-stack feature: root + both app instructions + feature spec + owning/consuming module specs + API contract.
- Exam integrity: above plus examination module spec and relevant ADRs; include transaction/idempotency/concurrency tests.
- Redis change: root + architecture + Redis ADR + affected module specs + operational validation.
- Deployment: root + architecture + workflow + deployment/operations docs.

Do not load every document by default. Expand context only when dependencies or uncertainty require it.
