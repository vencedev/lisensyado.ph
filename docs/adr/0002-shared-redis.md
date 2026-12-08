# ADR-002: One Shared Redis Deployment Initially

**Status:** Accepted  
**Date:** 2026-12-05

## Context
The system needs Redis-backed capabilities such as caching, rate limiting, temporary state, coordination, and BullMQ queues. Operating multiple Redis deployments adds cost and operational complexity.

## Decision
Start with one shared Redis deployment. Separate usage through key prefixes, purpose-built infrastructure services, explicit TTLs, and monitoring. Business modules do not receive unrestricted raw Redis access by default.

## Consequences
- Simpler initial operations and lower infrastructure complexity.
- Cache and queue workloads share memory and failure domain.
- Memory policy must account for BullMQ persistence and disposable cache data.
- Do not allow cache eviction to remove queue data. `noeviction` requires capacity monitoring and handling write failures.
- Separate Redis deployments can be introduced later through an ADR if measured isolation or reliability needs justify them.

## Open operational decisions
Persistence mode, memory sizing, backup policy, high availability, TLS/authentication, and environment topology.
