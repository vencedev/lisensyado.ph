# ADR-001: NestJS Modular Monolith

**Status:** Accepted  
**Date:** 2026-12-05

## Context
The product needs clear business-module boundaries while remaining straightforward to develop, deploy, and maintain during early product development.

## Decision
Use one NestJS backend application organized into business modules with explicit public interfaces. The API may run on a separate port/process from Next.js. A separate worker process may reuse backend modules for BullMQ consumers without turning each domain module into a microservice.

## Consequences
- Clear internal boundaries without distributed-system overhead.
- Modules can be tested and evolved independently within one deployable backend.
- Requires import-boundary discipline and avoidance of shared-database coupling between modules.
- Extract a service only when scale, team ownership, reliability, or deployment needs justify the operational cost.

## Revisit when
Independent scaling/deployment or team autonomy creates a measured need for service extraction.
