# Learning Content Module

**Status:** Proposed boundary; detailed behavior not yet approved.

## Purpose and ownership

Subjects, lessons, questions, assessment content, media metadata, and content versioning.

## Proposed dependencies

Organizations, Users.

Dependencies are through public module interfaces, not private repositories/entities.

## Initial capabilities

- content authoring and publishing
- question/lesson lifecycle
- lesson attachments for PDF and raster-image files, plus external video links
- versioning and revision workflow

## Math formatting

Store mathematical expressions as LaTeX in content strings, using `\(...\)`
for inline math and `\[...\]` for display math. The web client renders these
delimiters consistently wherever authored content appears, including lessons,
questions, answers, formal exams, program descriptions, and flashcards. Ordinary
text remains plain text.

## Lesson editor

- The editor's **Import JSON** dialog previews the document before replacing
  the current draft document. It uses the editor's existing lock and draft
  version; lesson metadata remains unchanged. Editing and deleting a Lesson are
  available from its actions dialog, and Lessons can be reordered within a
  Topic by drag and drop. Moving a Lesson to another Topic remains a separate
  action.
- Add a **Table of Contents** block anywhere in the lesson. Its links follow the current heading order and levels, including after a heading is edited or moved.
- Upload a PNG, JPEG or WebP in a question for a problem-specific diagram. To share a situation and image, use the same Group ID on each related question. The group stem, image, alternative text and caption are shared. Individual images stay on their respective question blocks.
- Question blocks can include an optional past board exam label, including standalone questions. For grouped problems, use the shared group label; for a single question, use its question-level label. Learners see the label in Practice and Lesson Mastery, and the existing Past Board Exams Only filter includes tagged questions. Answer-key provenance remains separate.
- Video blocks accept a managed MP4 upload or an HTTPS YouTube, Vimeo, MP4, WebM or Ogg URL. Direct media plays in the browser. Only YouTube and Vimeo use embedded players. External videos depend on provider availability and embedding permissions.
- Use **Pointer** to move diagram objects, **Rectangle select** or **Freeform select** to move several, and **Pen** to draw a freehand path. Delete selection removes selected objects.
- Table JSON needs text headers and a rows array with matching column counts. Invalid edits pause autosave and publication. Wait for pending uploads and the draft save before leaving.

Managed media is checked against the lesson on save and verified before publication. Published question blocks include image references and linked group presentation fields. Grading keys and explanations stay out of the public document.

## Boundary rules

- Examinations consumes approved assessment snapshots/public representations.
- Do not store attempt answers or scoring outcomes.
- Validate uploaded file metadata and access.

## Persistence and API

- Lessons store authored Markdown and reference rows in `lesson_materials`.
- Approved direction: Lessons use an **Embedded Lesson Document** imported as
  structured JSON and stored in object storage. PDF, image, and video lesson
  materials are not retained in the replacement reader.
- Material files use the configured S3-compatible object storage and are
  uploaded with short-lived presigned URLs. Admin-managed uploads accept PDFs
  and JPEG/PNG/WebP images without an application-level size cap; the storage
  provider and PostgreSQL metadata column still impose their technical limits.
  Image uploads are checked against their declared type and signature. Video
  materials are HTTPS links and are opened externally.
- Material metadata is persisted in PostgreSQL. Reviewee learning responses
  include signed file URLs only for lessons the Reviewee can access; locked
  lessons do not expose their material URLs.
- Content authoring and material upload routes are documented in the generated
  OpenAPI contract. The Admin Review Materials page previews lessons with the
  same `SubjectsLessonsView` used by Reviewees.
- `PATCH /content/lessons/{lessonId}` stages lesson metadata changes and
  requires the lesson's active editor lock; publication is a separate action.
- The authoring Subject list includes each Subject's `parentId` so Admin
  navigation can show its child Topics and direct lessons. Content remains
  attached to the Subject ID; Courses owns the hierarchy.
- `PATCH /content/subjects/{subjectId}/lessons/order` accepts the complete,
  ordered lesson ID list for one Topic. It updates published and draft ordering
  in one transaction, rejects stale lists, and refuses to reorder lessons with
  active editors.
- Admin/Instructor previews fetch Embedded Lesson Documents through the
  role-protected Content API; Reviewee reads remain entitlement-checked through
  the Learning API.
- Embedded Lesson JSON may carry structured Practice Questions and Flashcards.
  When used with an external AI assistant, the optional AI Master Prompt can
  derive source-grounded Flashcards and structure explicit practice problems
  as Questions; authors preview and publish all items. The API validates and
  upserts structured items by source Lesson/item identity. Items belong to
  the Lesson's Subject and inherit its free-preview setting. Questions join
  the existing Program Question Bank/Practice pool and Formal Exam candidate
  pool; cards join the Program Flashcards pool.
- Events/jobs: define names, payload versions, idempotency, and retry policy before implementation.

## Security and tenancy

- Authentication and authorization requirements must be specified per operation.
- Verify tenant/resource scope on the server.
- Minimize sensitive data in logs and job payloads.
- Define audit requirements for privileged or irreversible actions.

## Tests

At minimum, add unit tests for domain rules and integration tests for persistence and public interfaces. Add authorization, tenant-isolation, idempotency, concurrency, and failure/retry tests wherever the capability requires them.

## Open decisions

- [x] Content schema and supported question types: Single-Choice MCQ and Numerical (with tolerance)
- [x] Lesson edit-after-publish policy: Admin edits update the existing lesson
  title, summary, and Markdown body in place; this operation does not create a
  lesson revision or change its Subject, free-preview setting, attachments, or
  Embedded Lesson Document.
- [x] Media storage/provider: S3-compatible object storage (Cloudflare R2 / local dev adapter) via presigned URLs
- [x] Imported structured content lifecycle: source-grounded cards and explicit
  practice questions are previewed before publish, then upserted into existing
  Program learning pools.
- [ ] Review/approval workflow

## Implementation notes

Do not treat this document as a complete PRD or schema. Update it when decisions are approved, and link the relevant ADR and feature specs.

Local and production object-storage CORS policies must permit `PUT` requests
from the corresponding web-app origin for presigned lesson-material uploads.
