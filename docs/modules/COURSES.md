# Courses and Enrollment Module

**Status:** Proposed boundary; detailed behavior not yet approved.

## Purpose and ownership

**Program** taxonomy (`Program → Subject hierarchy`), **Reviewee** program
registrations, course publishing lifecycle, and enrollment rules.

## Proposed dependencies

Organizations, Content, Payments (through entitlement contract if needed).

Dependencies are through public module interfaces, not private repositories/entities.

## Initial capabilities

- Program-scoped root and child Subject creation for Admins, with unique
  Subject codes and persisted descriptions.
- Admin reordering of sibling Topics without changing their parent.
- Admin editing of Subject code, name, and description without changing its
  Program, parent, or sort order.
- course create/update/publish/archive
- course listing and detail
- enrollment lifecycle
- Admins can directly change a Reviewee's Program and target exam date
- Admins can directly change a Reviewee's Program and target exam date

## Boundary rules

- Do not own lesson/question internals.
- Do not infer paid access from client state.
- Use Content public interface for published content summaries.

## Persistence and API

- Subjects are scoped to a Program and uniquely identified by code within that
  Program; their name, description, and optional same-Program parent are stored
  durably. Existing Subjects remain roots.
- `POST /programs/{programId}/subjects` creates a root Subject when `parentId`
  is omitted, or a child Subject when `parentId` names a Subject in the same
  Program. The operation is restricted to Admins.
- `PATCH /programs/{programId}/subjects/{subjectId}` updates a Subject's code,
  name, and description. The operation is restricted to Admins and preserves
  its parent and sort order.
- `PATCH /programs/{programId}/subjects/order` reorders a complete sibling
  group of Topics transactionally; the nullable parent ID selects root or
  child Topics.
- `PATCH /admin/users/{userId}/program` replaces all of a Reviewee's Program
  registrations and requires a new target exam date. Any pending Program
  change request is rejected as superseded in the same transaction.
- `GET /admin/users/{userId}/programs` lets Admins view a Reviewee's current
  registrations before changing them.
- `PATCH /admin/users/{userId}/program` replaces all of a Reviewee's Program
  registrations and requires a new target exam date. Any pending Program
  change request is rejected as superseded in the same transaction.
- `GET /learning/programs/{programId}/overview` includes a recursive Topic
  tree for Reviewee lesson navigation. Lessons remain attached to their
  existing Subject.
- Admins can delete a Topic only after its lessons, questions, and flashcards
  have been removed and it has no child Topics; the delete checks and Subject
  removal run in one transaction. Parent references do not cascade on delete.
- The Admin content page presents Subjects as Topics and creates them from a
  details dialog that collects the Subject code, title, and description. An
  Add new card tile is available at the root and within each selected Topic;
  root Topics are created from the root tile, and child Topics or lessons from
  a selected Topic's tile.
- HTTP endpoints and OpenAPI schemas are defined per feature specification.
- Events/jobs: define names, payload versions, idempotency, and retry policy before implementation.

## Security and tenancy

- Authentication and authorization requirements must be specified per operation.
- Verify tenant/resource scope on the server.
- Minimize sensitive data in logs and job payloads.
- Define audit requirements for privileged or irreversible actions.

## Tests

At minimum, add unit tests for domain rules and integration tests for persistence and public interfaces. Add authorization, tenant-isolation, idempotency, concurrency, and failure/retry tests wherever the capability requires them.

## Open decisions

- [x] Course visibility and catalog rules: `Program → Subject → Course` in `Courses`; flagged free-preview lessons, **Practice**, and **Flashcards** accessible without **Subscription**
- [x] Enrollment eligibility and capacity: Multi-**Program** registration per **Reviewee**; full access gated by `Payments` entitlement
- [ ] Instructor/owner permissions
- [x] Paid/free entitlement policy: Per-**Program** **Subscription** with flagged free-preview items

## Implementation notes

Do not treat this document as a complete PRD or schema. Update it when decisions are approved, and link the relevant ADR and feature specs.
