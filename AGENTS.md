

# Lisensyado — Repository Constitution

**Status:** Active baseline. This file is always in scope. See [`GLOSSARY.md`](GLOSSARY.md) for canonical domain terms.

## Product and system intent

Lisensyado is a subscription-based licensure examination review SaaS. The initial focus is self-paced Civil Engineering review for **Reviewees**, extensible to multiple **Programs** and optional partner **Review Centers**. The system serves **Reviewees**, **Instructors**, and **Admins**.

The agreed technical shape is:
- `pnpm` workspace monorepo.
- Next.js 16.5 web application (`apps/web`).
- NestJS 12 API implemented as a **modular monolith** (`apps/api`).
- Neon PostgreSQL with Drizzle ORM as the durable source of truth.
- One shared Redis deployment initially, accessed through purpose-built infrastructure services.
- BullMQ for asynchronous jobs.
- S3-compatible object storage (Cloudflare R2 / local dev adapter) via presigned URLs.
- NestJS-generated OpenAPI (`openapi.json`) driving `openapi-typescript` + `openapi-fetch`.

Do not assume unconfirmed product behavior, pricing, role permissions, tenancy rules, exam rules, or data retention requirements.

## Non-negotiable engineering rules

1. **Inspect before editing.** Check the existing repository, package manager, scripts, conventions, tests, and current implementation before proposing or changing structure.
2. **Respect existing decisions.** Search `docs/adr/`, `GLOSSARY.md`, module specifications, API contracts, and feature specs before making architectural choices.
3. **Modular monolith.** Keep business modules in one NestJS application unless an approved ADR explicitly changes this. Separate process/port does not imply microservices.
4. **PostgreSQL owns durable truth.** Redis is not the authoritative store for users, enrollments, attempts, answers, scores, subscriptions, payments, or audit history.
5. **Shared Redis only by default.** Do not introduce another Redis deployment, cluster, database, or specialized Redis service without an approved ADR. Isolate keyspaces and APIs by purpose.
6. **No direct cross-module internals.** A module must not reach into another module's repositories, ORM entities, tables through internal code, or private services. Use documented public interfaces or events.
7. **Contract-first integration.** Agree on API behavior and schemas before parallel frontend/backend implementation. Keep OpenAPI and generated client types aligned.
8. **Validate all inputs at trust boundaries.** Enforce authentication, authorization, tenant scoping, validation, rate limits, and safe error handling on the server.
9. **Critical writes must be durable and idempotent.** Use database transactions, constraints, and idempotency where appropriate. Redis locks are supplementary, not the correctness foundation.
10. **Never fabricate completion.** Run relevant commands and report exact outcomes. If a command was not run, say so.
11. **Keep changes scoped.** Do not perform broad refactors, add dependencies, alter deployment topology, or change public contracts without explaining impact and obtaining approval where material.
12. **No production fake data.** Mock data belongs in tests, stories, or explicitly marked development fixtures.
13. **LaTeX for all math text (project-wide directive).** Any stored, generated, or rendered text involving math, formulas, equations, variables, Greek symbols, subscripts, superscripts, or technical expressions must use LaTeX (`\(...\)` for inline, `\[...\]` for display). Frontend UI must render math-capable text through `<MathText>` (`apps/web/components/content/MathText.tsx` / KaTeX) rather than raw text interpolation.
14. **Topic UI changes.** Read and follow [`docs/specifications/features/FEAT-courses-recursive-topics.md`](docs/specifications/features/FEAT-courses-recursive-topics.md), including its root-only learner summary/filter/selector rule and its hierarchical browse/authoring exception.

## Before every task

- Identify the user-visible outcome and acceptance criteria.
- Inspect relevant code and current git state.
- Read this file plus the narrowest applicable nested instructions.
- Read relevant module/API/ADR documents.
- Identify unknowns and risks. Ask one focused clarification if a missing decision blocks safe implementation.
- Propose a small implementation plan for non-trivial work.

## During implementation

- Prefer the smallest coherent vertical slice.
- Preserve established naming, formatting, and error conventions.
- Add or update tests with the behavior.
- Update OpenAPI, generated types, migrations, and docs when affected.
- Do not claim a feature is secure, production-ready, or complete merely because it compiles.

## Before finishing

Report:
1. What changed.
2. Files/modules affected.
3. Commands/tests run and their actual results.
4. Known gaps, assumptions, and follow-up decisions.
5. Any migration, environment, deployment, or operational steps.

Use [`docs/ai/TASK_COMPLETION_CHECKLIST.md`](docs/ai/TASK_COMPLETION_CHECKLIST.md).
