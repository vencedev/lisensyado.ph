# ADR-003: PostgreSQL Owns Durable Business State

**Status:** Accepted  
**Date:** 2026-12-05

## Context
The application includes transactional workflows where correctness and auditability matter, particularly exam attempts, answers, scores, enrollments, and payments.

## Decision
PostgreSQL (hosted on Neon, accessed via Drizzle ORM with explicit SQL migrations) is the authoritative durable store. Redis may cache or coordinate but cannot be the sole source of truth for durable business records or correctness-critical state transitions.

## Consequences
- Durable invariants use database transactions, constraints, and idempotency.
- Cache can be flushed and rebuilt without losing business truth.
- Derived projections must have a rebuild/reconciliation strategy.
- Critical DB-to-queue delivery should use a transactional outbox or approved equivalent.
