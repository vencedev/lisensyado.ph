# Learning Activity Module

**Status:** Proposed boundary; broader module behavior remains open.

## Purpose and ownership

Self-paced learning interactions such as lesson completion, flashcard activity, and practice activity.

## Proposed dependencies

Users, Courses, Content.

Dependencies are through public module interfaces, not private repositories/entities.

## Initial capabilities

- lesson activity
- flashcard review activity
- practice activity if not a formal exam
- learning event emission

Lesson mastery checks select up to three random Practice Question groups linked
to the selected Lesson per start; Topic-only questions are not used as
fallbacks. All sub-questions in a selected group stay together, and grading
uses only the questions included in that attempt.

Timed Practice attempts are stored as user-owned sessions. The Practice Center
shows the latest timed session for the active Program and keeps older timed
sessions in a “Show more” dialog; untimed practice is not included in history.
An active timed session resumes with its saved answers and original server
expiry time. These timed drills remain learning activities, not Formal Exams or
authoritative licensure assessment scores.

## Approved learner navigation behavior

- **Subjects & Lessons** suggests matching Topics and Lesson titles while
  typing, then searches accessible Lesson document content through the existing
  Program search endpoint. Math in result titles and excerpts is rendered.
  Selecting a content result opens its Lesson, scrolls to the matching block,
  and highlights the searched text when it appears in the block text.
- A Lesson reader links to Practice Center with that Lesson's source questions
  preselected. Reviewees start the practice session themselves.
- The Lesson reader links to Flash Cards filtered to that Lesson's active cards.
- Flash Cards are shuffled on entry. A popup filters by Topic (including nested
  Topics) or review status (Not reviewed, Again, Hard, Good, or Easy).
- Practice Center accepts a `lessonId` query parameter to show questions linked
  to that Lesson.

## Boundary rules

- Do not own Formal Exam attempts or authoritative licensure assessment scores.
- Persist Practice session history and active timed Practice state in PostgreSQL.
- Persist durable activity in PostgreSQL; Redis may accelerate ephemeral state.

## Persistence and API

- Database schema: **TBD**. Do not invent migrations or tables without a feature/data specification.
- Public application interface: **TBD**.
- HTTP endpoints and OpenAPI schemas: define per feature specification.
- Events/jobs: define names, payload versions, idempotency, and retry policy before implementation.

## Security and tenancy

- Authentication and authorization requirements must be specified per operation.
- Verify tenant/resource scope on the server.
- Minimize sensitive data in logs and job payloads.
- Define audit requirements for privileged or irreversible actions.

## Tests

At minimum, add unit tests for domain rules and integration tests for persistence and public interfaces. Add authorization, tenant-isolation, idempotency, concurrency, and failure/retry tests wherever the capability requires them.

## Open decisions

- [ ] Completion semantics
- [x] Flashcard scheduling algorithm: Lightweight spaced-repetition ratings (*Again / Hard / Good / Easy*) persisted in PostgreSQL
- [x] Offline behavior and synchronization: Online-first in v1 (offline sync deferred)
- [x] Practice-vs-exam boundary: Untimed **Practice** and **Flashcards** (with free-preview flags) live in `Learning`; timed **Formal Exams** live in `Examinations`

## Implementation notes

Do not treat this document as a complete PRD or schema. Update it when decisions are approved, and link the relevant ADR and feature specs.
