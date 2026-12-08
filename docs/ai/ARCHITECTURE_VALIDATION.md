# Architecture Validation and CI Scaffolding

**Status:** Proposed. Examples must be adapted to the actual monorepo and package manager.

## Enforcement layers

1. TypeScript strict mode and linting.
2. Module import boundary checks.
3. OpenAPI lint and generated type drift checks.
4. Unit/integration/contract tests.
5. Migration validation.
6. Build and dependency/security checks.
7. Runtime health, queue, Redis, and database monitoring.

## Module boundary manifest

`architecture-manifest.yaml` is an initial proposed map. Confirm actual paths before enforcing it. Keep the manifest and module documentation synchronized.

## ESLint boundary example

Use `no-restricted-imports` or dependency-cruiser. A generic example is included at `tooling/eslint-boundaries.example.cjs`. It is intentionally not wired to a particular ESLint version or directory layout.

## Suggested package scripts

Adapt names to the actual package manager and workspace:

```json
{
  "scripts": {
    "lint": "eslint .",
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "test:integration": "vitest run --config vitest.integration.config.ts",
    "openapi:lint": "redocly lint docs/openapi/openapi.yaml",
    "openapi:types": "openapi-typescript docs/openapi/openapi.yaml -o packages/contracts/src/generated.ts",
    "build": "turbo run build"
  }
}
```

Do not copy this blindly: scripts, package versions, paths, and test runners must match the repository.

## OpenAPI drift

If generated artifacts are committed, CI should regenerate them and fail on a dirty diff. If generated at build time, CI should verify generation succeeds and consumers compile against the output.

## Database migration checks

- Ensure migrations are deterministic and reviewed.
- Test upgrade from the supported previous schema.
- Avoid destructive changes in the same release that removes old application compatibility.
- Back up production before risky data migrations.
- Test rollback or document why forward-fix is the safer strategy.

## Redis and BullMQ checks

- Verify key prefixes and TTL behavior.
- Confirm queue keys cannot be evicted by cache policy.
- Monitor memory, rejected writes, queue age, retries, stalled jobs, and failed jobs.
- Test worker shutdown/restart and duplicate job delivery.
- Confirm cache outage does not corrupt durable business state.

## Risk-based test matrix

| Risk | Required validation |
|---|---|
| Authentication/authorization | negative permission tests, session expiry/revocation |
| Tenant isolation | cross-tenant access denial tests |
| Exam submission/scoring | transaction, duplicate submit, concurrent answer/submit, deadline tests |
| Payments/webhooks | signature, replay, duplicate and out-of-order event tests |
| Queue jobs | retry, idempotency, timeout, worker restart |
| Cache | miss, stale value, invalidation, Redis outage |
| Migrations | upgrade path, data preservation, rollback/forward-fix plan |
