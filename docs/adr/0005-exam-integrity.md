# ADR-005: Exam Integrity Uses Database-Enforced Invariants

**Status:** Accepted  
**Date:** 2026-12-05

## Context
Exam attempts involve deadlines, answer persistence, submission, and scoring. Duplicate requests, concurrent actions, client clock manipulation, and network retries must not corrupt results.

## Decision
The backend and PostgreSQL own attempt state and correctness. Use explicit state transitions, transactions, constraints, and idempotency. Redis locks may reduce contention but are not the correctness guarantee.

## Consequences
- Design attempt and answer invariants before implementation.
- Define assessment version/snapshot semantics.
- Test concurrent answer saves, submit races, duplicate submits, expiry, and retry behavior.
- The detailed state machine and scoring policy remain feature-level open decisions.
