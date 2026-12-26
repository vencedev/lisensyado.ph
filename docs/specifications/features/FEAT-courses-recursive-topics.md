# Feature Specification: Recursive Program Topics

**Status:** Implemented  
**Owner:** Product owner TBD  
**Last updated:** 2026-12-12

## 1. User outcome

Admins can organize a Program's Subjects as a recursive Topic hierarchy, with
lessons attached to any Topic. Reviewees can browse that same hierarchy and
open lessons within the selected Topic.

## 2. Context and evidence

- Subjects are currently flat and belong to one Program.
- Lessons, questions, and flashcards refer directly to a Subject.
- The Admin Review Materials page displays a flat Subject grid. The Reviewee
  lesson view groups lessons by Subject code.
- The user confirmed that nested Topics should appear to both Admins and
  Reviewees, with no product-level depth limit.
- Existing Subjects remain roots. Root Topic creation remains available
  through an Add new card tile.

## 3. Scope

### In scope

- Give a Subject an optional parent Subject in the same Program.
- Preserve existing Subjects as root Topics.
- Allow an Admin to create a child Topic or a lesson from a selected Topic.
- Allow an Admin to reorder sibling Topics by dragging their cards.
- Allow an Admin to reorder lessons within a Topic by dragging lesson cards.
- Allow root Topic creation from the root Add new card tile.
- Allow an Admin to edit a Topic's code, title, and description without
  changing its Program or parent.
- Show an Add new card tile at the root and every nested Topic level in Admin.
- Show child Topics and lessons together when a Topic is opened in Admin and
  Reviewee lesson navigation; support arbitrary nesting depth.
- Keep Topic deletion empty-only, including Topics with child Topics.

### Out of scope

- Moving or re-parenting existing Topics.
- Changing where lessons, questions, or flashcards are stored.
- Hierarchical grouping of Practice questions, Flashcards, or Formal Exams.
- A fixed maximum depth or a separate Topic permission model.

## 4. User flows

1. An Admin opens a Program and sees its root Topics and an Add new card tile.
2. Opening an existing Topic navigates into it without opening a creation
   prompt. The Admin can edit a Topic from its card and uses Add new card to
   create a child Topic or lesson.
3. From the root Topic list, Add new card opens the root Topic creation flow.
4. Opening any Topic shows its immediate child Topics and its lessons. The
   Admin can repeat this flow at any depth.
   Topic cards can be drag-reordered among siblings at the current level.
   Lesson cards can be drag-reordered within that Topic; selecting a lesson
   opens its actions dialog. Moving a lesson to another Topic remains separate.
5. A Reviewee opens a root Topic, navigates through child Topics, and selects
   a lesson. Back navigation returns to the parent Topic.
6. Deleting a Topic is unavailable while it has lessons, questions, flashcards,
   or child Topics; deletion never cascades through a hierarchy.

## 5. Acceptance criteria

- Each Subject has a nullable `parentId`; a parent must belong to the same
  Program. Existing rows remain root Topics after migration.
- Child Topic codes remain unique within their Program.
- Creating a Topic without `parentId` creates a root. Creating one with
  `parentId` creates a direct child after the server verifies the parent and
  Program.
- The hierarchy has no product-level depth cap. A Topic may have both child
  Topics and lessons.
- Learner-facing Program summaries and Topic filters or selectors show root
  Topics only. Child Topics remain available through hierarchical browse and
  authoring flows.
- Admin hierarchy navigation shows only the selected Topic's immediate
  children and lessons, and offers child Topic and lesson creation actions.
- Admins can reorder root Topics or child Topics within their current sibling
  list; reordering does not change their parent.
- Admin lesson cards reorder by drag and drop within their current Topic;
  lesson edit and delete actions are in the selected lesson's dialog.
- An Add new card tile appears in the Admin root Topic list and within every
  selected Topic's child list, including when that list is empty.
- Clicking an existing Topic navigates to it without opening the creation
  prompt. The prompt appears only after Add new card is selected.
- At the root, Add new card offers root Topic creation. Within a Topic, it
  offers child Topic or lesson creation.
- An Admin can edit code, title, and description from root, child, or selected
  Topic cards. Editing preserves the Topic's Program, parent, and sort order;
  duplicate codes within the Program are rejected.
- Reviewee lesson navigation shows child Topics and lessons together as cards,
  without Add new card or delete actions. Selecting a lesson opens its reader;
  Back returns to the selected Topic's card grid. Lessons remain attached to
  their existing Subject and retain their current entitlement and completion
  behavior.
- A Topic with any direct lesson, question, flashcard, or child Topic cannot be
  deleted. The check and delete remain safe against concurrent creation.
- The API contract is generated from NestJS OpenAPI and web types are
  regenerated from that contract.

## 6. Module ownership

- Owning module: Courses owns the Subject hierarchy and parent validation.
- Consuming modules:
  - Content supplies lesson/question/flashcard authoring data and checks
    content ownership during deletion through its public interface.
  - Learning obtains the hierarchy through the Courses public interface and
    joins lesson identities through the Content public interface.
  - Admin and Reviewee web views consume the generated API contract.
- No module reads another module's private repository or tables to construct
  the hierarchy.

## 7. API contract

Proposed operations and response changes:

- `POST /programs/{programId}/subjects` accepts optional nullable `parentId`.
  The existing Admin authorization remains required.
- `PATCH /programs/{programId}/subjects/{subjectId}` updates a Topic's code,
  name, and description. It is Admin-only and does not change `parentId`.
- `GET /content/programs/{programId}/authoring` returns Subject `parentId`
  alongside its current flat Subject array; the Admin constructs its
  navigation tree from that array.
- `PATCH /content/subjects/{subjectId}/lessons/order` accepts the complete
  ordered lesson ID list for one Topic. It updates published and draft order
  atomically, rejects stale lists, and requires affected lesson editors to be
  closed.
- `PATCH /programs/{programId}/subjects/order` accepts an optional nullable
  `parentId` and the complete ordered Subject ID list for that sibling group.
  It updates order transactionally and rejects stale or cross-parent lists.
- `GET /learning/programs/{programId}/overview` returns a recursive Topic tree
  and adds `subjectId` to lesson summaries, while retaining current lesson,
  practice, and flashcard fields.
- The existing Admin Topic delete operation returns a conflict if the Topic
  has content or children. Authorization and transaction behavior remain
  unchanged.

NestJS-generated OpenAPI is canonical; regenerate web client types after DTO
changes.

## 8. Data and consistency

- Add nullable `subjects.parent_id`, referencing `subjects.id`; the API
  additionally verifies both Topics belong to the requested Program.
- PostgreSQL remains the durable source of truth. No existing Subject or
  lesson relationship is rewritten.
- Topic creation validates the parent before insert. Parent assignment is
  immutable in this feature, so cycles cannot be created through the public
  contract.
- Topic deletion checks direct content and children in the existing
  transaction. Database referential integrity must prevent accidental
  cascading deletion of children.
- No background projection or eventual consistency is required.

## 9. Redis and background jobs

Not required.

## 10. Security and privacy

- Only Admin-authorized routes may create, update, or delete Topics.
- Validate the Program UUID and optional parent UUID at the API boundary.
- Verify the selected parent belongs to the target Program; do not trust a
  browser-supplied parent alone.
- Reviewee access and lesson entitlement checks remain server-enforced.
- Do not return private authoring data in the Reviewee Topic tree.

## 11. UX states

- Admin and Reviewee views provide clear root, child, and lesson states,
  including empty Topic and no published lesson states.
- Loading and API failures remain visible; create/delete failures are not
  reported as successful.
- Topic traversal and back navigation are keyboard-accessible and expose
  accessible names for the active Topic.
- The Add new card tile remains available beside Topics at every level in
  Admin. Reviewee cards do not expose authoring controls.

## 12. Observability

Use existing request/error logging. No new metrics or background processing
are required.

## 13. Test plan

- Courses unit tests for root and child creation, unknown/cross-Program parent
  rejection, Topic updates, duplicate code rejection, and nested hierarchy
  construction.
- Content/Admin tests that deletion is blocked by child Topics as well as
  content, and remains transactionally safe.
- Learning tests that the response includes nested Topics and subject-linked
  lessons without changing lock/completion behavior.
- OpenAPI generation and generated-client synchronization.
- Focused E2E coverage for root and nested navigation, child creation, lesson
  selection, and absence of Add new card and delete actions in the Reviewee
  view, plus drag-reordering of root and child Topics in Admin.

## 14. Risks and open decisions

- No product-level depth cap is requested. The API and UI must traverse
  arbitrarily nested data without recursive SQL depth limits.
- Questions and flashcards remain attached to Topics but are not rendered in
  the nested Reviewee lesson navigation.
- Product scope and hierarchy behavior were approved by the user before
  implementation.

## 15. Release and rollback

- Apply the additive nullable-parent migration before deploying API code that
  accepts nested Topics.
- Migration `0019_numerous_lenny_balinger` was applied to the configured
  database and its column, foreign key, check constraint, and supporting index
  were verified.
- Deploy the API/OpenAPI contract and regenerated web client with the UI.
- Existing Subjects remain roots, so current authoring and learner content
  continues to work after migration.
- Rollback the UI/API without deleting hierarchy data; retain the additive
  column until a separately reviewed data migration confirms it is unused.
