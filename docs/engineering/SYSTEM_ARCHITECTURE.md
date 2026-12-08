# System Architecture

**Status:** Proposed baseline; validate against the deployed repository and approved ADRs.

## Runtime shape

- `apps/web`: Next.js user-facing application.
- `apps/api`: NestJS modular-monolith HTTP API.
- `apps/worker` or API-hosted worker process: BullMQ consumers. Prefer a separate process entrypoint sharing backend modules where operationally useful; do not split business modules into microservices.
- PostgreSQL: durable business state.
- Shared Redis: cache, BullMQ, rate limits, ephemeral state, and coordination with keyspace separation.
- Object storage: uploaded documents, images, and generated files.

The web and API may run on different ports/hosts. In local development, a common arrangement is web `:3000` and API `:4000`. In production, route through HTTPS domains/reverse proxy. Ports are deployment details, not module boundaries.

## Proposed monorepo

```text
apps/
  web/
  api/
  worker/                 # optional separate process entrypoint
packages/
  contracts/              # OpenAPI source/generated types, if shared here
  config/
  shared/                 # only genuinely cross-cutting utilities
infrastructure/
  docker/
  nginx/
  deployment/
  monitoring/
docs/
  engineering/
  modules/
  specifications/
  decisions/
  ai/
```

Adapt to the existing repository; do not restructure solely to match this diagram.

## Data ownership

PostgreSQL is authoritative for accounts, organizations, memberships, courses, content metadata, enrollments, exam attempts/answers/scores, durable progress, subscriptions, payments, notification records, and audit history.

Redis is disposable/derived/ephemeral. Cache misses must be recoverable from PostgreSQL or another durable source. Do not make correctness depend on cache presence.

## Redis conventions

Proposed key format:

```text
lis:{environment}:v1:{module}:{purpose}:{identifier}
```

Examples:
- `lis:dev:v1:courses:cache:published-list:<hash>`
- `lis:prod:v1:auth:otp:<subject>`
- `lis:prod:v1:security:rate:login:<subject>`
- `lis:prod:v1:learning:presence:<user-id>`

Use explicit TTLs, bounded values, versioned key formats, metrics, and invalidation after successful DB commit. Add jitter to broad cache expiry where stampedes are possible.

A shared Redis deployment requires deliberate memory and persistence configuration because BullMQ queue data and disposable cache data have different durability needs. Do not use an eviction policy that can silently evict queue keys. `noeviction` avoids eviction but writes can fail at the memory limit; monitor capacity and define alerting/retention. Final Redis persistence, memory, and backup settings are **OPEN DECISIONS**.

## Background jobs

Use BullMQ for email, notifications, reports, media/content processing, analytics aggregation, and other work that need not block a request. Define job payload versions, idempotency, retry/backoff, timeout, concurrency, dead-letter/manual recovery, and graceful shutdown.

For critical database changes that must trigger jobs, use a transactional outbox or an explicitly approved equivalent. Never assume a DB transaction and Redis enqueue are one atomic transaction.

## Exam integrity

The server and PostgreSQL own attempt state, deadlines, answer persistence, submission, scoring, and final results. Use transaction boundaries, constraints, idempotency keys, and explicit state transitions. Client clocks and Redis locks are not authoritative.

## API and security

- REST under `/api/v1` (proposed).
- OpenAPI is the contract.
- Validate DTOs and response schemas at boundaries where appropriate.
- Use secure, HttpOnly, SameSite cookies when cookie sessions are selected; define CSRF and CORS policy.
- OAuth redirect/callback URLs must match the configured provider console and deployed API/web topology.
- Validate payment/provider webhooks with signatures and idempotent event handling.
- Store secrets outside source control.

Authentication mechanism, tenant model, deployment topology, and provider choices remain **OPEN DECISIONS** until approved.

## Operations

Add structured logs, request IDs, error tracking, metrics, health/readiness checks, DB migration discipline, backups/restore tests, queue monitoring, Redis memory monitoring, and deployment rollback procedures.
