# Module Boundaries

**Status:** Proposed baseline.

## Ownership map

| Module | Owns | Must not own |
|---|---|---|
| Auth | credentials, sessions/tokens, OAuth identity linkage | user profile business data |
| Users | profile and user lifecycle data | credential/session internals |
| Organizations | organizations, memberships, tenant policy | course content |
| Courses | course metadata, publishing, enrollment rules | lesson/question internals |
| Content | subjects, lessons, questions, media metadata, content versions | exam attempt lifecycle |
| Learning | study activity and learning interactions | authoritative exam scoring |
| Examinations | attempts, answers, deadlines, submission, scoring | payment provider integration |
| Progress | derived progress summaries and projections | source-of-truth learning/exam records |
| Payments | plans, subscriptions, invoices, provider events | access decisions outside its public contract |
| Notifications | notification preferences, records, delivery orchestration | ownership of business events |

These are initial boundaries, not a finalized schema or full feature inventory.

## Dependency rules

1. A module may depend on its own internals.
2. A module may call another module only through a documented exported interface/application port.
3. A module must not import another module's private persistence layer, ORM entity, or internal service.
4. Shared code must remain technical and generic. Business rules belong to their owning module.
5. Cross-module asynchronous reactions use versioned events/jobs where eventual consistency is acceptable.
6. Synchronous calls are acceptable when the caller needs an immediate result and a clear public contract exists.
7. Avoid circular dependencies. If two modules need each other, revisit ownership or introduce an application-level orchestration boundary.

## Cross-module examples

- Courses asks Organizations whether a caller can manage a course through a public authorization/organization interface; it does not query organization tables directly.
- Examinations consumes a published assessment representation from Content; it does not read Content's private repositories.
- Progress consumes learning/exam events or public query interfaces and maintains derived projections.
- Payments emits subscription/payment state changes; other modules consume a stable public entitlement contract rather than reading payment tables.
- Notifications reacts to events and owns delivery attempts, not the originating business workflow.

## Tenant isolation

The tenant model is **OPEN DECISION**. Until approved, do not assume every user belongs to one organization or that organization IDs supplied by the browser are trusted. Every tenant-scoped query must derive and verify scope server-side.

## Enforcement

Start with explicit module public entrypoints and code review. Add dependency-cruiser or ESLint import restrictions only after actual paths and exceptions are confirmed. See `architecture-manifest.yaml` and `docs/ai/ARCHITECTURE_VALIDATION.md`.
