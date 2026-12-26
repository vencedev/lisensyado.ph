# Feature Specification: Embedded Lesson Reader and Visual Authoring

**Status:** Approved
**Owner:** Product + Engineering
**Last updated:** 2026-12-25

## 1. User outcome

Reviewees read structured lesson content in the Lisensyado application and can highlight text, mark text or blocks, add private Markdown notes, bookmark passages, and search the Program without using PDF/image previews or external video frames.

Admins can author lessons in a visual block editor or import lesson content as
structured JSON.

## 2. Context and evidence

The current [lesson material preview](/apps/web/components/learning/LessonMaterialPreview.tsx) supports PDF and image iframe/image rendering, while lesson Markdown and video links are separate materials. This feature replaces those lesson-material presentation modes with an embedded reader.

Existing PDF, image, and video lesson materials will be permanently removed rather than migrated or preserved.

## 3. Scope

### In scope

- Replace PDF, image, and video lesson-material previews with an **Embedded Lesson Document** reader.
- Provide a full-page Admin editor with draggable lesson blocks,
  autosaved drafts, preview, and explicit publishing.
- Edit lesson metadata and structured content through one draft lifecycle,
  including content staged through JSON import.
- Create inline Practice Questions and Flashcards, and link existing canonical
  assessment items into a lesson.
- Draw basic rectangles, lines, and text labels on diagram blocks.
- Upload managed images, MP4 video, and WebVTT captions for lesson blocks.
- Support JSON import and best-effort normalization with warnings for possible import errors.
- Reader blocks: headings, paragraphs, lists, tables, LaTeX math, images, callouts/quotes, code blocks, video embeds, columns, and technical diagrams.
- Private Reviewee annotations: text highlights, markers, bookmarks, Markdown notes, and Program-wide search.
- Stable block IDs plus character offsets for highlight anchors, with text snippets for repair.
- Block- or heading-level bookmarks that can also target a selected text passage.
- Markdown notes attached to a block and shown in a right-side notes panel.
- Annotation persistence across devices and sign-in sessions.
- Legacy annotation preservation; annotations whose source text or block no longer exists remain visible as unavailable source content.

### Out of scope

- Real-time collaborative annotations.
- Instructor/Admin visibility into private Reviewee annotations.
- Annotation export in Markdown or PDF/print form.
- Annotation editing by offline clients or offline synchronization.
- Compatibility rendering for legacy PDF, image, or video lesson materials.
- Real-time collaborative editing.
- A general-purpose vector drawing application; advanced diagrams may still be
  imported as SVG.

## 4. User flows

### Read and annotate

1. The Reviewee opens a Lesson.
2. The reader fetches the Lesson's Embedded Lesson Document from object storage.
   Question and flashcard reference blocks are not rendered inline; their
   imported items remain available in the Practice and Flash Cards pools.
3. A table of contents lists the document headings. Selecting a heading shows
   that section, including nested headings, until the next heading at the same
   or a higher level; selecting **All topics** restores the full document.
4. Selecting supported text opens contextual Highlight, Marker, and Note
   actions. Highlights and markers retain the selected text offsets and appear
   with a yellow marker-style background.
5. The Reviewee can also bookmark a block and create a private Markdown note.
6. The API stores the annotation under the Reviewee and Lesson.
7. The annotation reappears across devices and sign-in sessions.

### Import JSON

1. An Admin creates a Lesson draft or opens an existing lesson draft, then
   pastes, uploads, or loads its JSON.
2. When used with an external AI assistant, the optional AI Master Prompt can
   derive Flashcards from source-supported definitions, principles, formulas,
   and other recall-worthy facts. It may structure explicit practice problems
   as Practice Questions but does not turn ordinary exposition into exam
   questions.
3. The JSON is normalized into the draft. The author previews the draft,
   import warnings, and counts of structured Practice Questions and Flashcards.
4. The API only distributes structured items supplied in `questions[]` and
   `flashcards[]`; it does not generate content. Valid items are associated
   with the Lesson's Subject and inherit its free-preview setting.
5. The API reports warnings for invalid or unsupported blocks and assessment
   items.
6. On publish, the API stores the normalized document and upserts imported
   Practice Questions and Flashcards using the source Lesson and stable item
   IDs. Re-importing unchanged items does not create duplicates or increment a
   question version. Items omitted from a later import are not automatically
   deleted, preserving existing assessment references.
7. Questions appear in the Question Bank and Practice pool. They are also
   eligible for Formal Exams under the existing Program-wide question-pool
   behavior. Flashcards appear in the Program's Flashcards pool.
8. Reviewees continue to see the last published version while the draft is
   being edited; they see the new version only after publication succeeds.

### Manually author a lesson

1. An Admin opens a lesson draft and acquires its time-limited
   editor lock.
2. The author adds, edits, and reorders blocks, including inline questions and
   flashcards. Supported media is uploaded as a managed asset.
3. Changes autosave to the single draft for the lesson. A version check rejects
   stale writes; a lost lock pauses editing and saving.
4. The author previews the draft and explicitly publishes it. Publication
   updates lesson metadata, the learner document, and assessment links in one
   database transaction. Reviewees continue to read the prior published
   version until that transaction succeeds.

### Program-wide search

1. The Reviewee searches from the Lesson reader.
2. The API loads and parses the available Program Lesson documents.
3. It returns matching Lessons and block anchors.
4. Selecting a result opens the Lesson and scrolls/focuses the matched block.

### Deleted or changed content

1. An author publishes an updated Lesson document.
2. Existing annotations remain linked to block IDs or repaired through text snippets.
3. An annotation that cannot be repaired remains attached to the Lesson and is displayed as unavailable source content.

## 5. Acceptance criteria

- A Lesson has at most one canonical Embedded Lesson Document.
- PDF, image, and video lesson-material records are no longer rendered or accepted as new Lesson materials.
- Imported JSON is never rejected solely because optional unsupported fields can be normalized; warnings identify each normalization or skipped field.
- Each Lesson has at most one editable draft. Saving requires the active
  editor lock and matching draft version; an expired or competing lock prevents
  writes.
- Lesson edits and JSON imports remain unpublished until explicit publication;
  Reviewees see only the last published document and metadata.
- The visual editor supports adding, editing, removing, and drag-reordering
  supported blocks, including inline Practice Questions and Flashcards.
- The diagram canvas supports drawing rectangles and lines, placing text
  labels, selecting objects individually or by rectangular/freeform selection,
  moving selected objects, and deleting the selection, while retaining imported
  SVG content.
- Publishing validates referenced managed media and atomically updates the
  published lesson and its canonical assessment-item links.
- Publishing fails with an actionable error if a question block cannot be
  normalized into a canonical Practice Question; grouped problems are never
  published with missing sub-questions.
- The publish confirmation warns that updates to linked assessment items may
  also affect other assessment pools.
- Structured imported Practice Questions and Flashcards are previewed before
  publishing, scoped to the Lesson's Subject, and inherit its free-preview
  setting.
- Published question and flashcard reference blocks remain linked to their
  canonical assessment items but are not rendered inline in the Reviewee
  reader; those items remain available in Practice and Flash Cards.
- The optional AI Master Prompt, used with an external AI assistant, can derive
  source-grounded Flashcards; the author must review and publish them. The API
  does not generate assessment content from lesson prose.
- Re-importing an item with the same source Lesson and item ID updates it
  instead of creating a duplicate. Missing item IDs receive deterministic IDs
  from the normalized content.
- Items omitted from a later import remain in their learning pools; removal is
  an explicit content-management action.
- Invalid items are skipped with warnings; imported Questions enter the
  Question Bank/Practice pool and the existing Program-wide Formal Exam
  candidate pool.
- Every rendered block has a stable block ID.
- The reader provides a keyboard-operable table of contents for document
  headings in a dropdown, with a way to restore the full document after
  filtering to a section.
- Notes and marks are available from a dropdown that can open automatically
  when the Reviewee chooses **Note** for selected text.
- The lesson list does not occupy a persistent side column while reading; a
  compact lesson picker keeps lesson switching available on demand.
- Selecting supported text offers contextual highlight, marker, and note
  actions; saved text annotations preserve their exact offsets and highlights
  render with a yellow marker-style background.
- Highlight anchors contain Lesson, block ID, character offsets, selected text, and creation state.
- A Reviewee cannot read or mutate another Reviewee's annotations.
- Annotations are durable in PostgreSQL and remain private to the Reviewee.
- Program-wide search only searches Lessons available to the Reviewee's registered Program and entitlement state.
- A changed or deleted source block does not delete the annotation; it is marked unavailable.
- Loading, empty, and import-warning states are accessible and keyboard operable.

## 6. Module ownership

- Owning module: Content
- Consuming modules: Learning
- Durable annotation storage: Learning
- Public interfaces:
  - Content authoring operations for lesson document import and retrieval
  - Learning operations for private annotations and Program-wide document search
- No direct cross-module repository or table access.

## 7. API contract

The generated OpenAPI contract must define operations for:

- Importing/updating an Embedded Lesson Document.
- Previewing a normalized Embedded Lesson Document and its distributable
  Practice Question and Flashcard counts.
- Fetching an authorized Lesson document.
- Searching the Reviewee's registered Program.
- Creating, listing, updating, and deleting Highlights, Markers, Bookmarks, and Markdown Notes.

No public contract is approved until the OpenAPI operation schemas and generated web client types are synchronized.

## 8. Data and consistency

- PostgreSQL owns Lesson metadata and private annotation records.
- Object storage owns the canonical Embedded Lesson Document JSON.
- PostgreSQL owns imported Practice Questions and Flashcards. Their source
  Lesson/item identity makes re-imports idempotent; item rows remain associated
  with the Lesson's Subject and entitlement setting.
- Annotation records must reference the Lesson and include stable block and text-anchor fields.
- Annotation writes use database transactions and unique constraints where appropriate.
- PostgreSQL stores draft metadata, a monotonically increasing draft version,
  editor locks, managed asset metadata, and the published-document pointer.
- Object storage holds separate draft and published document objects.
- Publishing is explicit; draft edits do not change learner-visible content.
- A draft version check and active lock are required for writes. The editor lock
  expires after ten minutes without renewal.
- Managed asset uploads use short-lived presigned PUT URLs. Learner media is
  streamed through authenticated, entitlement-checked routes with byte-range
  support.
- Published lesson assessment links are distinct from canonical question and
  flashcard records; linked items remain in their pools according to existing
  Program-wide behavior.
- Legacy PDF/image/video records should be deleted with their Lesson-material cleanup behavior.
- Annotation retention follows account/Lesson deletion rules; no separate retention period is defined.

## 9. Redis and background jobs

Not required.

Program-wide search loads and parses documents online-first. If volume or latency makes request-time loading unsuitable, add a PostgreSQL searchable-text projection in a later ADR-backed change.

## 10. Security and privacy

- Content authoring routes require Admin authorization.
- Lesson document and search routes require authentication and enforce Program registration/subscription/preview scope on the server.
- Annotation routes require authentication and bind every read/write to `req.user.id`.
- Signed object URLs must have short lifetimes and must not be exposed for locked Lessons.
- JSON import is validated for supported block types, nesting, URLs, object limits, and safe rendering.
- Raw JSON is never interpolated as HTML.
- Images and video embeds require allowlisted HTTPS sources and explicit embed metadata.
- Audit requirements for Admin/Instructor document replacement are TBD.

## 11. UX states

- Loading document
- Empty or malformed document
- Import warnings
- Locked/permission denied
- Search no results
- Annotation save pending/error
- Unavailable annotation source
- Keyboard navigation and selection support
- Reduced-motion support

## 12. Observability

- Log document import failures and normalization counts without storing document text or annotation content.
- Log object-storage fetch failures.
- Track document and search latency separately.
- Do not log annotation text or selected snippets.

## 13. Test plan

- Unit tests for JSON block normalization and warning generation.
- Import tests for valid/invalid Practice Questions and Flashcards, source
  Lesson scoping, entitlement inheritance, and idempotent upserts.
- Unit tests for highlight anchor serialization and repair.
- Content authorization tests for locked/free-preview Lessons.
- Draft lock, optimistic version, publication, assessment-link, and learner
  visibility tests.
- Annotation tenant/privacy tests proving cross-Reviewee isolation.
- Search tests for registered Programs and locked Lessons.
- Object-storage failure tests.
- In-place document update tests.
- Draft edits remain invisible to Reviewees until successful publication.
- Legacy material deletion tests.
- Web reader E2E tests for highlighting, markers, bookmarks, Markdown notes, and search.
- Accessibility tests for keyboard selection, notes panel, and search results.

## 14. Risks and open decisions

- JSON document size and safe nesting limits are not yet specified.
- External image/embed URL allowlisting policy is not yet specified.
- Program-wide search latency depends on document count and must be measured before enabling broadly.
- Imported content format is: top-level `questions[]` containing `id`, `type`,
  `prompt`, `answerKey`, `explanation`, and `choices` for MCQs; and
  `flashcards[]` containing `id`, `front`, and `back`. IDs are stable within a
  Lesson; absent IDs are generated deterministically.
- Annotation data retention when a Lesson or account is deleted is not yet specified.
- Bulk deletion of legacy objects and database records requires an explicit migration and rollback procedure.

## 15. Release and rollback

1. Back up the configured PostgreSQL database, then apply the lesson
   authoring migration with `pnpm --filter api db:migrate`.
2. Verify the migration-created tables, indexes, and assessment-link backfill.
3. Configure object storage and browser CORS for short-lived lesson asset
   uploads before enabling the editor in the web deployment.
4. Deploy the API, generated OpenAPI/client types, and web application together.
5. Roll back the application without removing the additive schema. Do not apply
   the migration in production until its backup and object-storage setup are
   confirmed.
