# Feature Specification: Program Leaderboards

**Status:** Approved  
**Owner:** Product owner TBD  
**Last updated:** 2026-12-11

## 1. User outcome

Authenticated Reviewees can compare their progress with other Reviewees in the
same Program during the current board-exam season.

## 2. Context and evidence

- The user requested a new Leaderboards page linked from the profile menu.
- The user selected three separate rankings: mock-exam average, readiness, and
  activity; same-Program scope; nickname display; and an Admin-managed
  per-Program board-exam schedule that starts a new season.
- The user approved separate boards, season-only readiness, and an activity
  board counting completed attempts of Admin-classified Mock Board and
  Evaluation exams. A newly created schedule starts a season; correcting the
  active schedule date does not reset it. Past seasons are retained but are not
  shown initially. Show the top 50 plus the signed-in Reviewee's own rank;
  equal metric values share dense ranks.
- Exams are classified by Admin in the new leaderboard management page.
  Existing exams remain unranked until explicitly classified.
- No approved leaderboard feature specification, page, or API route currently
  exists. `docs/specifications/features/README.md` says product requirements
  must be validated before implementation.
- `ProgressService` currently calculates an individual, lifetime-oriented
  projection. Readiness uses lesson completion, flashcard review, and recent
  exam scores; exam average uses the latest ten completed attempts.
- `users.targetExamDate` is an individual Reviewee field. There is no
  Admin-managed Program schedule or season record.
- `exams` has no exam-type field. Practice answers are graded but not persisted.
  Flashcard reviews are upserted per Reviewee/card, so the existing record
  represents the most recent review, not every review event.
- The current authorization model has fixed roles. Custom roles and
  per-feature grants are explicitly out of scope for this feature.

## 3. Scope

### In scope

- A new `/leaderboards` page and a profile-menu link.
- Three separate boards, not a weighted combined score:
  - Average score across eligible completed exam attempts.
  - Readiness recalculated from current-season activity.
  - Count of eligible completed exam attempts ("Exam Activity").
- Ranking Reviewees only against other Reviewees registered in the same
  Program.
- Admin-managed exam schedule and season records per Program.
- An Admin page for creating a new per-Program season, correcting the active
  schedule date without resetting, and classifying exams.
- Exam classification as `Mock Board`, `Evaluation`, or another type; only
  `Mock Board` and `Evaluation` are eligible for the requested rankings.
- Display a Reviewee's nickname, falling back to their account name. Do not
  expose email addresses on the board. Show their custom profile image when
  available, with the shared initials fallback otherwise.
- Subtle animation and interaction effects that respect
  `prefers-reduced-motion`.

### Out of scope

- Custom roles and per-feature permission assignment.
- A composite score that combines all three boards.
- Using each Reviewee's personal target exam date as a season boundary.
- Ranking general Practice answers; Question-of-the-Day XP is the only
  exception.
- A public, unauthenticated leaderboard.

## 4. User flows

1. A Reviewee opens Leaderboards from the profile menu.
2. The page automatically shows the current season for the Reviewee's primary
   registered Program, using the same first-registration convention as the
   dashboard. No Program selector is shown.
3. The Reviewee switches between the three independent ranking views.
4. An Admin creates a new board-exam schedule for a Program, which starts a
   new season and closes the previous season. Correcting the active schedule
   date does not start a new season.
5. An Admin classifies exams as Mock Board, Evaluation, or Other. Existing
   exams remain unranked until classified. Only submitted attempts of Mock
   Board and Evaluation exams count toward these boards.

## 5. Acceptance criteria

- Only authenticated Reviewees registered in a Program can see that Program's
  leaderboard. The server verifies registration; a browser-supplied Program ID
  alone is not trusted.
- A Reviewee cannot retrieve a different Program's leaderboard without being
  registered in that Program.
- The page offers independent Average Score, Readiness, and Exam Activity
  rankings. No implicit weights combine the metrics.
- The XP ranking provides an accessible disclosure explaining its point
  weights, eligible exam rules, and selected time window. Default rewards are
  20 XP per perfect Lesson Mastery Check, 5 XP per flashcard reviewed in the period, 15 XP per daily
  check-in, and the Admin-configured XP award (50 XP by default) per distinct
  eligible exam plus 5 XP per correct answer in that exam's best submitted
  attempt. Check-ins are account-wide. A Question of the Day earns its
  Admin-configured reward (5 XP by default) only when the Reviewee's first
  answer that day is correct.
- Completion alone earns half the configured lesson reward, including half points
  for odd amounts. A perfect check earns the full reward, replacing completion
  credit for the same lesson in that window. Order and retries do not increase
  the cap. Completion still drives readiness independently of XP.
- Admins manage rewards by Program at `/admin/rewards` through
  `PATCH /admin/programs/{programId}/xp-rewards`. Nonnegative integer amounts
  for mastery, flashcard review, daily check-in and best exam correct answers
  and correct first-try Questions of the Day apply to existing and new
  activity. Exam base awards remain per exam.
- A registered Reviewee can submit the current Question of the Day through
  `POST /progress/programs/{programId}/question-of-the-day/check`. The server
  verifies the assigned daily question and stores one first answer per
  Reviewee per day; only a correct first answer earns the configured XP.
- Registered Reviewees can read their own current Program season rewards through
  `GET /progress/programs/{programId}/xp`. The profile and task labels use the
  same scoring rules as the unfiltered Program season board. Flashcard sets show
  credited and remaining XP. Practice answers other than the Question of the
  Day and planner setup have no XP award.
  A successful action animates only a positive change confirmed by the server.
  Reduced motion keeps the total and accessible announcement without travel.
  With no active season, the response has a null season ID and no task credits.
- Admins with exam-classification access can set a non-negative integer XP
  award for each Mock Board or Evaluation exam. The award is granted once per
  eligible exam based on the best submitted attempt; the correct-answer bonus
  remains separate.
- The page automatically uses the Reviewee's primary registered Program and
  does not prompt them to select a Program.
- The subject filter lists only root Topics; child Topics are not separate
  filter choices.
- Average Score is the arithmetic mean of earned-points percentages across the
  Reviewee's submitted eligible exam attempts in the current season.
- Exam Activity counts each submitted eligible attempt once.
- Readiness applies the existing Progress readiness formula to current-season
  data and the Program's current lesson/card totals. Only current-season
  eligible exam attempts contribute to its exam component. The exam average
  uses all qualifying attempts in the season, not the existing latest-ten
  lifetime projection.
- Reviewees with no qualifying data are shown as unranked, not as a fabricated
  zero-score participant.
- Names use nickname when non-empty, otherwise account name. Emails and
  internal identifiers are not returned to leaderboard clients. Entries
  include only a temporary profile-image URL when an image is configured.
- Creating a new Admin-managed schedule for a Program starts and records a
  new season. A season change is durable in PostgreSQL.
- Correcting the current season's board-exam date does not reset or replace the
  season record.
- The existing personal target exam date remains separate from the
  Admin-managed schedule.
- Past seasons remain stored but are not selectable in the initial page.
- Show at most 50 ranked Reviewees per board, plus the signed-in Reviewee when
  outside the top 50. Equal metric values share dense ranks.
- Animations are disabled or reduced when the user requests reduced motion.
- Loading, empty, error, and unauthorized states are covered.

## 6. Module ownership

- Owning module: Progress owns season-scoped leaderboard projections and read
  APIs.
- Consuming modules:
  - Courses verifies Program registration through its public interface.
  - Examinations owns exam types and authoritative attempts/scores.
  - Learning supplies durable lesson and flashcard activity through its public
    interface, including Question-of-the-Day answers.
  - Users supplies display names and temporary profile-image URLs through a
    public profile interface.
  - Admin manages per-Program exam schedules through the Progress public
    interface.
- No module reads another module's private tables or repositories.

## 7. API contract

Proposed operations; finalize schemas and errors before parallel client/API
implementation:

- `GET /progress/programs/{programId}/leaderboards/current` returns the active
  season metadata and the three metric datasets. Each entry contains an
  optional temporary `avatarUrl`. Requires authentication and Program
  registration.
- `POST /progress/programs/{programId}/question-of-the-day/check` verifies and
  records the registered Reviewee's first answer for the current Question of
  the Day, and returns any XP awarded.
- `POST /admin/programs/{programId}/leaderboard-seasons` creates a new
  Admin-managed board-exam schedule and season; `PATCH
  /admin/programs/{programId}/leaderboard-seasons/current` corrects its date
  without resetting. Both require the existing Admin role.
- `GET /admin/programs/{programId}/leaderboard-management` returns the schedule
  and exams with their types for the Admin management page.
- `PATCH /admin/exams/{examId}/type` assigns `mock_board`, `evaluation`, or
  `other` to an exam. Requires the existing Admin role.

NestJS-generated OpenAPI remains canonical; regenerate web client types after
the contract is approved.

## 8. Data and consistency

- Add durable per-Program season records containing the board-exam date,
  start/end timestamps, and creator. A season begins when an Admin creates a
  new schedule; the previous season ends at that timestamp.
- Enforce at most one active season per Program. Schedule changes and season
  closure/start must be transactionally consistent.
- Add an exam type owned by Examinations. Existing exams default to `other`
  and must be explicitly classified before they become eligible.
- Exam rankings use submitted attempts and their durable submission timestamp.
- Average Score is the simple mean of per-attempt percentage scores. Readiness
  uses the existing lesson/card/exam weighting, with current-season completions,
  distinct cards whose latest review is within the season, and all eligible
  season exam attempts.
- Season readiness needs dated lesson completions, dated flashcard review
  records, and eligible exam attempts. The current flashcard upsert supports
  counting distinct cards reviewed during a season, not total review events.
- Leaderboard projections are derived from PostgreSQL source records and must
  be rebuildable. Redis is not authoritative.
- Question-of-the-Day first answers are stored durably, with a database
  uniqueness constraint limiting each Reviewee to one recorded attempt per
  day.
- Prior seasons are retained as durable records; whether prior-season results
  are visible in the UI is an open decision.

## 9. Redis and background jobs

Not required for the initial feature. Do not introduce a Redis leaderboard
cache before measuring a need. If added later, PostgreSQL remains authoritative
and cache entries must be rebuildable and season-scoped.

## 10. Security and privacy

- Require authentication and enforce Program registration on every read.
- Require the existing Admin role for schedule management. Custom role grants
  are a separate feature.
- Only the Admin role can create seasons, correct the current schedule, or
  classify exams.
- Return only display name, optional temporary profile-image URL, rank, and
  metric values; do not expose email, account IDs, or unrelated profile data.
- Validate Admin schedule changes and exam-type values server-side.
- Prevent cross-Program data leakage and include authorization tests.

## 11. UX states

- Loading state while season and rankings load.
- Clear empty state when no season is configured or no eligible attempts exist.
- Explicit error state with retry affordance.
- Disabled/reduced animation under `prefers-reduced-motion`.
- Responsive layout for the three boards and visible indication of Program,
  season, metric, and the Reviewee's own standing.
- Show up to 50 entries per board; append the Reviewee's own rank if outside
  that list. Ties use dense ranking.
- Keyboard-accessible metric tabs and focus indicators.

## 12. Observability

- Record schedule/season creation with Admin actor, Program, and season ID;
  never log credentials or unnecessary profile data.
- Measure leaderboard query latency and failures by operation and Program,
  without emitting Reviewee names or scores as metric labels.
- Alert on failed schedule changes and projection/query errors.

## 13. Test plan

- Unit tests for season transitions, metric aggregation, ties, and empty data.
- API integration tests for same-Program authorization, cross-Program
  rejection, Admin-only schedule/type changes, schedule correction without a
  reset, and season-boundary filtering.
- Tests that in-progress/expired attempts do not count and unrelated exam
  types do not enter the boards.
- Migration tests for season storage and exam-type backfill.
- OpenAPI/client type synchronization.
- E2E tests for menu navigation, three ranking views, schedule/season display,
  loading/empty/error states, responsive rendering, and reduced motion.

## 14. Risks and open decisions

The current flashcard model stores only the latest review per Reviewee/card.
Initial readiness therefore counts distinct cards whose latest review occurred
during the season, not total review events.

## 15. Release and rollback

- Requires PostgreSQL migrations for per-Program seasons and exam types.
- Deploy schema/API before enabling the web route; regenerate OpenAPI client
  types in the same change.
- Do not enable the profile-menu link before the page and API are deployed.
- Existing exams default to Other and remain excluded until Admin classification.
- Roll back by hiding the menu link and disabling the route/API while retaining
  season and exam-type records for safe forward recovery.
