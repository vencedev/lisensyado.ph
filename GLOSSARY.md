# Lisensyado

Lisensyado is a subscription-based licensure examination review platform, initially focused on self-paced Civil Engineering review and extensible to multiple licensure programs and optional partner review centers.

## Language

**User**:
Any authenticated person with an account on Lisensyado.
_Avoid_: Account, member

**Account Role**:
One of the built-in access categories **Admin** or **Reviewee**. A **User** may also hold one or more **Staff Roles**.
_Avoid_: Staff role

**Reviewee**:
A **User** registered in one **Program** at a time to prepare for and take
licensure review and exams. A Reviewee may request to change their registered
Program.
_Avoid_: Candidate, student, examinee

**Program**:
A licensure discipline or board exam track that a **Reviewee** registers for and studies within.
_Avoid_: Track, major, discipline

**Subject**:
A taxonomy node within a **Program** (such as MSTE, HGE, or SEC in Civil
Engineering) used to organize learning and assessment content. A Subject may
have a parent Subject and child Subjects; the user-facing name for a Subject
node is **Topic**.
_Avoid_: Category, module

**Topic**:
The user-facing name for a **Subject** in the Program hierarchy. A Topic may
contain child Topics and lessons.
_Avoid_: Category, module

**Instructor**:
A **User** who authors or teaches review content and courses; the corresponding access is granted through a custom **Staff Role**, not a built-in **Account Role**.
_Avoid_: Teacher, tutor, author

**Review Center**:
An optional partner organization that manages its own **Reviewees**, **Instructors**, and courses.
_Avoid_: Org, tenant, school

**Leaderboard Season**:
A period of Reviewee rankings for a **Program**, started when an **Admin**
creates a board-exam schedule.
_Avoid_: Personal exam countdown, target exam date

**Formal Exam**:
A timed, scored assessment attempt with strict server-enforced integrity rules.
_Avoid_: Quiz, test, drill

**Practice**:
An untimed or self-paced learning drill or flashcard activity.
_Avoid_: Mock exam, formal exam

**Practice Question**:
A structured question with a prompt, answer key, and explanation, associated
with a **Subject** for the Question Bank and **Practice**. **Formal Exam**
eligibility follows the **Program**'s question-pool rules.
_Avoid_: Problem, quiz

**Flashcard**:
A two-sided learning item used in **Practice**, with a prompt on one side and
its answer on the other.
_Avoid_: Study card

**Subscription**:
A paid, time-bound plan granting a **Reviewee** entitlement to a specific **Program** (or bundle of **Programs**).
_Avoid_: Membership, tier

**Admin**:
A **User** with all available platform **Capabilities** and authority over custom **Staff Roles**.
_Avoid_: Superuser

**Capability**:
An application-defined business action that can be granted to a **Staff Role**. The API enforces a **Capability** independently of which **Role Portal** a **User** is viewing.
_Avoid_: Task, when referring to access

**Staff Role**:
A custom, Admin-managed set of **Capabilities** assignable to existing **Users**, such as Instructor, Moderator, or Finance. A Staff Role may present all **Programs** or selected Programs in its **Role Portal**.
_Avoid_: User type

**Role Portal**:
A staff interface associated with a **Staff Role**. A **User** can switch between portals for their assigned **Staff Roles**; each portal presents its selected Program workspaces, while API access remains the union of assigned **Capabilities**.
_Avoid_: Role-specific application

**Payment Proof**:
A receipt image or transaction reference submitted by a **Reviewee** in **Support Chat** after paying using a **Subscription** plan's payment instructions.
_Avoid_: Screenshot, slip, attachment

**Support Chat**:
The in-app 1-on-1 message thread between a **Reviewee** and an **Admin** used for **Payment Proof** submission and billing or platform support.
_Avoid_: Ticket, inbox, DM

**Embedded Lesson Document**:
A structured JSON document stored as a **Lesson** material and rendered in the Lisensyado reader.
_Avoid_: PDF, document, lesson source

**Lesson Annotation**:
A private **Reviewee** highlight, marker, bookmark, or Markdown note attached to an **Embedded Lesson Document**.
_Avoid_: Comment, feedback

**Highlight**:
A **Lesson Annotation** that selects a range of text in an **Embedded Lesson Document**.
_Avoid_: Selection

**Marker**:
A **Lesson Annotation** that visually marks text or a block as significant.
_Avoid_: Underline, callout

**Bookmark**:
A **Lesson Annotation** that identifies a block, heading, or selected passage for later navigation.
_Avoid_: Saved page

**Markdown Note**:
A private Markdown-formatted **Lesson Annotation** attached to a block in an **Embedded Lesson Document**.
_Avoid_: Comment, note file
