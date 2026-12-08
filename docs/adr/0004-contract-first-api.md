# ADR-004: Contract-First API Integration

**Status:** Accepted  
**Date:** 2026-12-05

## Context
Frontend and backend development may proceed in parallel. Independent assumptions about payloads and errors create integration churn.

## Decision
Use reviewed NestJS-generated OpenAPI (`openapi.json`) as the canonical integration contract. Generate `apps/web` TypeScript types and client artifacts via `openapi-typescript` + `openapi-fetch`.

## Consequences
- Contract changes are reviewed before parallel implementation.
- Generated types reduce drift but do not replace runtime validation or tests.
- NestJS (`apps/api`) is the single canonical OpenAPI source; DTOs and runtime validation stay aligned with the exported `openapi.json`.
- Breaking changes require an explicit compatibility and rollout plan.
