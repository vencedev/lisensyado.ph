import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: text('email').notNull().unique(),
    fullName: text('full_name').notNull(),
    nickname: text('nickname'),
    schoolName: text('school_name'),
    role: text('role').notNull().default('reviewee'),
    isActive: boolean('is_active').notNull().default(true),
    allowMultipleSessions: boolean('allow_multiple_sessions')
      .notNull()
      .default(false),
    targetExamDate: text('target_exam_date'),
    avatarObjectKey: text('avatar_object_key'),
    presenceMode: text('presence_mode').notNull().default('online'),
    lastActiveAt: timestamp('last_active_at', { withTimezone: true }),
    passwordHash: text('password_hash'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check('users_role_check', sql`${table.role} IN ('admin', 'reviewee')`),
    check(
      'users_presence_mode_check',
      sql`${table.presenceMode} IN ('online', 'focus', 'break', 'offline')`,
    ),
  ],
);

export const staffRoles = pgTable(
  'staff_roles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    description: text('description'),
    status: text('status').notNull().default('draft'),
    programScope: text('program_scope').notNull().default('all'),
    createdByUserId: uuid('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    updatedByUserId: uuid('updated_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    activatedAt: timestamp('activated_at', { withTimezone: true }),
    retiredAt: timestamp('retired_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('staff_roles_name_lower_idx').on(
      sql`lower(trim(${table.name}))`,
    ),
    check(
      'staff_roles_name_check',
      sql`length(trim(${table.name})) BETWEEN 2 AND 50 AND lower(trim(${table.name})) NOT IN ('admin', 'reviewee')`,
    ),
    check(
      'staff_roles_status_check',
      sql`${table.status} IN ('draft', 'active', 'retired')`,
    ),
    check(
      'staff_roles_program_scope_check',
      sql`${table.programScope} IN ('all', 'selected')`,
    ),
  ],
);

export const staffRoleCapabilities = pgTable(
  'staff_role_capabilities',
  {
    staffRoleId: uuid('staff_role_id')
      .notNull()
      .references(() => staffRoles.id, { onDelete: 'cascade' }),
    capabilityKey: text('capability_key').notNull(),
    grantedByUserId: uuid('granted_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('staff_role_capabilities_role_key_idx').on(
      table.staffRoleId,
      table.capabilityKey,
    ),
    index('staff_role_capabilities_key_idx').on(table.capabilityKey),
  ],
);

export const userStaffRoles = pgTable(
  'user_staff_roles',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    staffRoleId: uuid('staff_role_id')
      .notNull()
      .references(() => staffRoles.id, { onDelete: 'restrict' }),
    assignedByUserId: uuid('assigned_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    assignedAt: timestamp('assigned_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('user_staff_roles_user_role_idx').on(
      table.userId,
      table.staffRoleId,
    ),
    index('user_staff_roles_role_user_idx').on(table.staffRoleId, table.userId),
  ],
);

export const staffRoleLayouts = pgTable('staff_role_layouts', {
  staffRoleId: uuid('staff_role_id')
    .primaryKey()
    .references(() => staffRoles.id, { onDelete: 'cascade' }),
  navigationOrder: jsonb('navigation_order')
    .$type<string[]>()
    .notNull()
    .default([]),
  updatedByUserId: uuid('updated_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const staffRoleAudit = pgTable(
  'staff_role_audit',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    actorUserId: uuid('actor_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    staffRoleId: uuid('staff_role_id').references(() => staffRoles.id, {
      onDelete: 'set null',
    }),
    targetUserId: uuid('target_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    action: text('action').notNull(),
    beforeJson: jsonb('before_json').$type<Record<string, unknown>>(),
    afterJson: jsonb('after_json').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('staff_role_audit_created_at_idx').on(table.createdAt),
    index('staff_role_audit_role_idx').on(table.staffRoleId, table.createdAt),
  ],
);

export const sessions = pgTable('sessions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const authLoginChallenges = pgTable(
  'auth_login_challenges',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    pendingTokenHash: text('pending_token_hash').notNull(),
    status: text('status').notNull().default('pending'),
    emailCodeHash: text('email_code_hash'),
    emailCodeAttempts: integer('email_code_attempts').notNull().default(0),
    emailCodeSends: integer('email_code_sends').notNull().default(0),
    emailCodeExpiresAt: timestamp('email_code_expires_at', {
      withTimezone: true,
    }),
    emailCodeSentAt: timestamp('email_code_sent_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [index('auth_login_challenges_user_idx').on(table.userId)],
);

export const oauthAccounts = pgTable(
  'oauth_accounts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    providerAccountId: text('provider_account_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('oauth_provider_account_idx').on(
      table.provider,
      table.providerAccountId,
    ),
  ],
);

export const programs = pgTable('programs', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  examGuidelines: text('exam_guidelines'),
  examCoverage: text('exam_coverage'),
  examProgramJson: text('exam_program_json'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const staffRolePrograms = pgTable(
  'staff_role_programs',
  {
    staffRoleId: uuid('staff_role_id')
      .notNull()
      .references(() => staffRoles.id, { onDelete: 'cascade' }),
    programId: uuid('program_id')
      .notNull()
      .references(() => programs.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('staff_role_programs_role_program_idx').on(
      table.staffRoleId,
      table.programId,
    ),
    index('staff_role_programs_program_role_idx').on(
      table.programId,
      table.staffRoleId,
    ),
  ],
);

export const subjects = pgTable(
  'subjects',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    programId: uuid('program_id')
      .notNull()
      .references(() => programs.id, { onDelete: 'cascade' }),
    parentId: uuid('parent_id'),
    code: text('code').notNull(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [
    uniqueIndex('subjects_program_code_idx').on(table.programId, table.code),
    uniqueIndex('subjects_program_id_id_idx').on(table.programId, table.id),
    foreignKey({
      name: 'subjects_program_parent_fk',
      columns: [table.programId, table.parentId],
      foreignColumns: [table.programId, table.id],
    }).onDelete('restrict'),
    check(
      'subjects_not_self_parent_check',
      sql`${table.parentId} IS NULL OR ${table.parentId} <> ${table.id}`,
    ),
  ],
);

export const programRegistrations = pgTable(
  'program_registrations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    programId: uuid('program_id')
      .notNull()
      .references(() => programs.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('program_registrations_user_program_idx').on(
      table.userId,
      table.programId,
    ),
  ],
);

export const programChangeRequests = pgTable(
  'program_change_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    currentProgramId: uuid('current_program_id')
      .notNull()
      .references(() => programs.id, { onDelete: 'restrict' }),
    requestedProgramId: uuid('requested_program_id')
      .notNull()
      .references(() => programs.id, { onDelete: 'restrict' }),
    targetExamDate: text('target_exam_date').notNull(),
    status: text('status').notNull().default('pending'),
    requestedAt: timestamp('requested_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    decidedByUserId: uuid('decided_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    rejectionReason: text('rejection_reason'),
  },
  (table) => [
    index('program_change_requests_user_status_idx').on(
      table.userId,
      table.status,
    ),
  ],
);

export const programXpRewards = pgTable('program_xp_rewards', {
  programId: uuid('program_id').primaryKey().references(() => programs.id, { onDelete: 'cascade' }),
  lesson: integer('lesson').notNull(),
  flashcard: integer('flashcard').notNull(),
  checkin: integer('checkin').notNull(),
  perCorrect: integer('per_correct').notNull(),
  questionOfDay: integer('question_of_day').notNull().default(5),
}, (table) => [
  check('program_xp_rewards_nonnegative', sql`${table.lesson} >= 0 AND ${table.flashcard} >= 0 AND ${table.checkin} >= 0 AND ${table.perCorrect} >= 0 AND ${table.questionOfDay} >= 0`),
]);

export const questionOfDayAttempts = pgTable(
  'question_of_day_attempts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    programId: uuid('program_id')
      .notNull()
      .references(() => programs.id, { onDelete: 'cascade' }),
    questionId: uuid('question_id')
      .notNull()
      .references(() => questions.id, { onDelete: 'cascade' }),
    answeredDate: text('answered_date').notNull(),
    answeredAt: timestamp('answered_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    correct: boolean('correct').notNull(),
  },
  (table) => [
    uniqueIndex('question_of_day_attempts_user_date_idx').on(
      table.userId,
      table.answeredDate,
    ),
    index('question_of_day_attempts_season_xp_idx')
      .on(table.programId, table.userId, table.answeredAt)
      .where(sql`${table.correct} = true`),
  ],
);

export const programExamSeasons = pgTable(
  'program_exam_seasons',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    programId: uuid('program_id')
      .notNull()
      .references(() => programs.id, { onDelete: 'cascade' }),
    boardExamDate: text('board_exam_date').notNull(),
    startsAt: timestamp('starts_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    createdBy: uuid('created_by').references(() => users.id, {
      onDelete: 'set null',
    }),
  },
  (table) => [
    uniqueIndex('program_exam_seasons_active_program_idx')
      .on(table.programId)
      .where(sql`${table.endsAt} IS NULL`),
  ],
);

export const lessons = pgTable('lessons', {
  id: uuid('id').defaultRandom().primaryKey(),
  subjectId: uuid('subject_id')
    .notNull()
    .references(() => subjects.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  summary: text('summary').notNull(),
  bodyMarkdown: text('body_markdown').notNull(),
  documentObjectKey: text('document_object_key'),
  isPublished: boolean('is_published').notNull().default(true),
  isFreePreview: boolean('is_free_preview').notNull().default(false),
  estimatedMinutes: integer('estimated_minutes').notNull().default(20),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const lessonDrafts = pgTable('lesson_drafts', {
  lessonId: uuid('lesson_id')
    .primaryKey()
    .references(() => lessons.id, { onDelete: 'cascade' }),
  subjectId: uuid('subject_id')
    .notNull()
    .references(() => subjects.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  summary: text('summary').notNull(),
  bodyMarkdown: text('body_markdown').notNull(),
  documentObjectKey: text('document_object_key'),
  isFreePreview: boolean('is_free_preview').notNull().default(false),
  estimatedMinutes: integer('estimated_minutes').notNull().default(20),
  sortOrder: integer('sort_order').notNull().default(0),
  updatedBy: uuid('updated_by').references(() => users.id, {
    onDelete: 'set null',
  }),
  version: integer('version').notNull().default(1),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const lessonEditorLocks = pgTable('lesson_editor_locks', {
  lessonId: uuid('lesson_id')
    .primaryKey()
    .references(() => lessons.id, { onDelete: 'cascade' }),
  holderUserId: uuid('holder_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const lessonAnnotations = pgTable(
  'lesson_annotations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    lessonId: uuid('lesson_id')
      .notNull()
      .references(() => lessons.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    blockId: text('block_id'),
    startOffset: integer('start_offset'),
    endOffset: integer('end_offset'),
    selectedText: text('selected_text'),
    markdown: text('markdown'),
    color: text('color'),
    unavailable: boolean('unavailable').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('lesson_annotations_user_lesson_idx').on(
      table.userId,
      table.lessonId,
    ),
  ],
);

export const lessonMaterials = pgTable(
  'lesson_materials',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    lessonId: uuid('lesson_id')
      .notNull()
      .references(() => lessons.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    type: text('type', { enum: ['pdf', 'image', 'video'] }).notNull(),
    objectKey: text('object_key').unique(),
    videoUrl: text('video_url'),
    contentType: text('content_type'),
    contentLength: integer('content_length'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      'lesson_materials_source_check',
      sql`(${table.type} = 'video' AND ${table.videoUrl} IS NOT NULL AND ${table.objectKey} IS NULL) OR (${table.type} IN ('pdf', 'image') AND ${table.videoUrl} IS NULL AND ${table.objectKey} IS NOT NULL)`,
    ),
  ],
);

export const lessonAssets = pgTable(
  'lesson_assets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    lessonId: uuid('lesson_id')
      .notNull()
      .references(() => lessons.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    title: text('title').notNull(),
    objectKey: text('object_key').notNull().unique(),
    contentType: text('content_type').notNull(),
    contentLength: integer('content_length').notNull(),
    isPublished: boolean('is_published').notNull().default(false),
    uploadedBy: uuid('uploaded_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      'lesson_assets_type_check',
      sql`${table.type} IN ('image', 'video', 'caption')`,
    ),
    index('lesson_assets_lesson_type_idx').on(table.lessonId, table.type),
  ],
);

export type QuestionGroupSnapshot = {
  id: string;
  label: string;
  answerSource?: string;
  pastBoardExamLabel?: string;
  stem: string;
  diagram?: { svg: string; alt: string; caption?: string };
  image?: { assetId?: string; url: string; alt: string; caption?: string };
  table?: { headers: unknown[]; rows: unknown[][] };
};

export const questions = pgTable(
  'questions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    subjectId: uuid('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    type: text('type').notNull(), // 'mcq' | 'numerical'
    prompt: text('prompt').notNull(),
    diagramSvg: text('diagram_svg'),
    tagsJson: text('tags_json'),
    difficulty: text('difficulty').notNull().default('medium'), // 'easy' | 'medium' | 'hard'
    choicesJson: text('choices_json'), // JSON string[] for mcq
    answerKey: text('answer_key').notNull(),
    explanation: text('explanation').notNull(),
    detailedSolutionJson: text('detailed_solution_json'),
    groupKey: text('group_key'),
    groupOrder: integer('group_order'),
    groupJson: jsonb('group_json').$type<QuestionGroupSnapshot | null>(),
    isFreePreview: boolean('is_free_preview').notNull().default(false),
    retiredAt: timestamp('retired_at', { withTimezone: true }),
    version: integer('version').notNull().default(1),
    sourceLessonId: uuid('source_lesson_id').references(() => lessons.id, {
      onDelete: 'set null',
    }),
    sourceItemId: text('source_item_id'),
  },
  (table) => [
    uniqueIndex('questions_source_lesson_item_idx').on(
      table.sourceLessonId,
      table.sourceItemId,
    ),
  ],
);

export const flashcards = pgTable(
  'flashcards',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    subjectId: uuid('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    front: text('front').notNull(),
    back: text('back').notNull(),
    isFreePreview: boolean('is_free_preview').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    retiredAt: timestamp('retired_at', { withTimezone: true }),
    sourceLessonId: uuid('source_lesson_id').references(() => lessons.id, {
      onDelete: 'set null',
    }),
    sourceItemId: text('source_item_id'),
  },
  (table) => [
    uniqueIndex('flashcards_source_lesson_item_idx').on(
      table.sourceLessonId,
      table.sourceItemId,
    ),
  ],
);

export const lessonAssessmentItems = pgTable(
  'lesson_assessment_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    lessonId: uuid('lesson_id')
      .notNull()
      .references(() => lessons.id, { onDelete: 'cascade' }),
    itemType: text('item_type').notNull(),
    questionId: uuid('question_id').references(() => questions.id, {
      onDelete: 'restrict',
    }),
    flashcardId: uuid('flashcard_id').references(() => flashcards.id, {
      onDelete: 'restrict',
    }),
    blockId: text('block_id'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      'lesson_assessment_items_type_check',
      sql`(${table.itemType} = 'question' AND ${table.questionId} IS NOT NULL AND ${table.flashcardId} IS NULL) OR (${table.itemType} = 'flashcard' AND ${table.flashcardId} IS NOT NULL AND ${table.questionId} IS NULL)`,
    ),
    uniqueIndex('lesson_assessment_items_question_idx')
      .on(table.lessonId, table.questionId)
      .where(sql`${table.questionId} IS NOT NULL`),
    uniqueIndex('lesson_assessment_items_flashcard_idx')
      .on(table.lessonId, table.flashcardId)
      .where(sql`${table.flashcardId} IS NOT NULL`),
    uniqueIndex('lesson_assessment_items_block_idx')
      .on(table.lessonId, table.blockId)
      .where(sql`${table.blockId} IS NOT NULL`),
    index('lesson_assessment_items_lesson_idx').on(table.lessonId),
  ],
);

export const assessmentItemLocks = pgTable(
  'assessment_item_locks',
  {
    itemType: text('item_type').notNull(),
    itemId: uuid('item_id').notNull(),
    holderUserId: uuid('holder_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      'assessment_item_locks_type_check',
      sql`${table.itemType} IN ('question', 'flashcard')`,
    ),
    uniqueIndex('assessment_item_locks_item_idx').on(
      table.itemType,
      table.itemId,
    ),
  ],
);

export const userActivatedFlashcards = pgTable(
  'user_activated_flashcards',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    flashcardId: uuid('flashcard_id')
      .notNull()
      .references(() => flashcards.id, { onDelete: 'cascade' }),
    activatedAt: timestamp('activated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('user_activated_flashcards_user_card_idx').on(
      table.userId,
      table.flashcardId,
    ),
  ],
);

export const lessonCompletions = pgTable(
  'lesson_completions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    lessonId: uuid('lesson_id')
      .notNull()
      .references(() => lessons.id, { onDelete: 'cascade' }),
    completedAt: timestamp('completed_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('lesson_completions_user_lesson_idx').on(
      table.userId,
      table.lessonId,
    ),
  ],
);

export const lessonPracticeProgress = pgTable(
  'lesson_practice_progress',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    lessonId: uuid('lesson_id')
      .notNull()
      .references(() => lessons.id, { onDelete: 'cascade' }),
    attemptsCount: integer('attempts_count').notNull().default(0),
    bestScore: integer('best_score').notNull().default(0),
    totalQuestions: integer('total_questions').notNull().default(0),
    bestPercentage: integer('best_percentage').notNull().default(0),
    perfected: boolean('perfected').notNull().default(false),
    lastAttemptAt: timestamp('last_attempt_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('lesson_practice_progress_user_lesson_idx').on(
      table.userId,
      table.lessonId,
    ),
  ],
);

export const learningTrailEvents = pgTable('learning_trail_events', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  programId: uuid('program_id')
    .notNull()
    .references(() => programs.id, { onDelete: 'cascade' }),
  lessonId: uuid('lesson_id').references(() => lessons.id, {
    onDelete: 'cascade',
  }),
  subjectCode: text('subject_code'),
  lessonTitle: text('lesson_title'),
  eventType: text('event_type').notNull(), // 'lesson_opened' | 'lesson_completed' | 'practice_submitted' | 'practice_perfected'
  title: text('title').notNull(),
  message: text('message').notNull(),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
}, (table) => [
  index('learning_trail_perfected_idx')
    .on(table.userId, table.createdAt, table.lessonId)
    .where(sql`${table.eventType} = 'practice_perfected'`),
]);

export const flashcardReviews = pgTable(
  'flashcard_reviews',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    flashcardId: uuid('flashcard_id')
      .notNull()
      .references(() => flashcards.id, { onDelete: 'cascade' }),
    rating: text('rating').notNull(),
    nextReviewAt: timestamp('next_review_at', { withTimezone: true }).notNull(),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('flashcard_reviews_user_card_idx').on(
      table.userId,
      table.flashcardId,
    ),
  ],
);

export const exams = pgTable(
  'exams',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    programId: uuid('program_id')
      .notNull()
      .references(() => programs.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description').notNull(),
    durationMinutes: integer('duration_minutes').notNull(),
    examType: text('exam_type').notNull().default('other'),
    xpAward: integer('xp_award').notNull().default(50),
    isFreePreview: boolean('is_free_preview').notNull().default(false),
    isPublished: boolean('is_published').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      'exams_exam_type_check',
      sql`${table.examType} IN ('other', 'mock_board', 'evaluation', 'readiness_check')`,
    ),
  ],
);

export const examQuestions = pgTable(
  'exam_questions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    examId: uuid('exam_id')
      .notNull()
      .references(() => exams.id, { onDelete: 'cascade' }),
    questionId: uuid('question_id')
      .notNull()
      .references(() => questions.id, { onDelete: 'cascade' }),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [
    uniqueIndex('exam_questions_exam_question_idx').on(
      table.examId,
      table.questionId,
    ),
  ],
);

export const examAttempts = pgTable('exam_attempts', {
  id: uuid('id').defaultRandom().primaryKey(),
  examId: uuid('exam_id')
    .notNull()
    .references(() => exams.id, { onDelete: 'cascade' }),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  status: text('status').notNull().default('in_progress'), // 'in_progress' | 'submitted' | 'expired'
  startedAt: timestamp('started_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  submittedAt: timestamp('submitted_at', { withTimezone: true }),
  score: integer('score'),
  totalItems: integer('total_items').notNull(),
  subjectBreakdownJson: text('subject_breakdown_json'),
});

export const examAttemptItems = pgTable(
  'exam_attempt_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    attemptId: uuid('attempt_id')
      .notNull()
      .references(() => examAttempts.id, { onDelete: 'cascade' }),
    questionId: uuid('question_id').references(() => questions.id, {
      onDelete: 'set null',
    }),
    questionVersion: integer('question_version').notNull(),
    subjectCode: text('subject_code').notNull(),
    type: text('type').notNull(),
    promptSnapshot: text('prompt_snapshot').notNull(),
    diagramSvgSnapshot: text('diagram_svg_snapshot'),
    choicesSnapshotJson: text('choices_snapshot_json'),
    answerKeySnapshot: text('answer_key_snapshot').notNull(),
    explanationSnapshot: text('explanation_snapshot'),
    detailedSolutionSnapshotJson: text('detailed_solution_snapshot_json'),
    sortOrder: integer('sort_order').notNull(),
    selectedAnswer: text('selected_answer'),
    isCorrect: boolean('is_correct'),
    answeredAt: timestamp('answered_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('exam_attempt_items_attempt_question_idx').on(
      table.attemptId,
      table.questionId,
    ),
  ],
);

export const subscriptionPlans = pgTable(
  'subscription_plans',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    programId: uuid('program_id')
      .notNull()
      .references(() => programs.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    pricePhp: integer('price_php').notNull(),
    durationType: text('duration_type')
      .$type<'fixed' | 'seasonal'>()
      .notNull()
      .default('fixed'),
    durationDays: integer('duration_days'),
    seasonalBoardExamDate: text('seasonal_board_exam_date'),
    qrImageUrl: text('qr_image_url'),
    paymentLink: text('payment_link'),
    isActive: boolean('is_active').notNull().default(true),
  },
  (table) => [
    check(
      'subscription_plans_duration_type_check',
      sql`${table.durationType} IN ('fixed', 'seasonal')`,
    ),
    check(
      'subscription_plans_duration_values_check',
      sql`(${table.durationType} = 'fixed' AND ${table.durationDays} > 0 AND ${table.seasonalBoardExamDate} IS NULL) OR (${table.durationType} = 'seasonal' AND ${table.durationDays} IS NULL AND ${table.seasonalBoardExamDate} IS NOT NULL)`,
    ),
  ],
);

export const subscriptions = pgTable('subscriptions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  programId: uuid('program_id')
    .notNull()
    .references(() => programs.id, { onDelete: 'cascade' }),
  planId: uuid('plan_id')
    .notNull()
    .references(() => subscriptionPlans.id),
  status: text('status').notNull().default('active'), // 'active' | 'expired' | 'cancelled'
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const supportThreads = pgTable('support_threads', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const supportMessages = pgTable('support_messages', {
  id: uuid('id').defaultRandom().primaryKey(),
  threadId: uuid('thread_id')
    .notNull()
    .references(() => supportThreads.id, { onDelete: 'cascade' }),
  senderUserId: uuid('sender_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  senderRole: text('sender_role').notNull(), // 'reviewee' | 'admin'
  body: text('body').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const paymentProofs = pgTable('payment_proofs', {
  id: uuid('id').defaultRandom().primaryKey(),
  threadId: uuid('thread_id')
    .notNull()
    .references(() => supportThreads.id, { onDelete: 'cascade' }),
  messageId: uuid('message_id')
    .notNull()
    .references(() => supportMessages.id, { onDelete: 'cascade' }),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  planId: uuid('plan_id')
    .notNull()
    .references(() => subscriptionPlans.id),
  objectKey: text('object_key').notNull(),
  status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected'
  reviewedByUserId: uuid('reviewed_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  reviewNote: text('review_note'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
});

export const studyCheckins = pgTable(
  'study_checkins',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    checkinDate: text('checkin_date').notNull(), // YYYY-MM-DD (UTC+8)
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('study_checkins_user_date_idx').on(
      table.userId,
      table.checkinDate,
    ),
  ],
);

export const studySubjectTargets = pgTable(
  'study_subject_targets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    programId: uuid('program_id')
      .notNull()
      .references(() => programs.id, { onDelete: 'cascade' }),
    subjectCode: text('subject_code').notNull(),
    weeklyTargetMinutes: integer('weekly_target_minutes')
      .notNull()
      .default(180),
    targetMasteryPct: integer('target_mastery_pct').notNull().default(80),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('study_subject_targets_user_program_subject_idx').on(
      table.userId,
      table.programId,
      table.subjectCode,
    ),
  ],
);

export const studyPlannerSetups = pgTable(
  'study_planner_setups',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    programId: uuid('program_id')
      .notNull()
      .references(() => programs.id, { onDelete: 'cascade' }),
    dailyMinutes: integer('daily_minutes').notNull().default(90),
    studyMethod: text('study_method').notNull().default('chop_suey'),
    studyTechnique: text('study_technique').notNull().default('pomodoro'),
    pomodoroFocusMinutes: integer('pomodoro_focus_minutes').notNull().default(25),
    pomodoroShortBreakMinutes: integer('pomodoro_short_break_minutes')
      .notNull()
      .default(5),
    pomodoroLongBreakMinutes: integer('pomodoro_long_break_minutes')
      .notNull()
      .default(15),
    pomodoroCyclesBeforeLongBreak: integer('pomodoro_cycles_before_long_break')
      .notNull()
      .default(4),
    setupCompletedAt: timestamp('setup_completed_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('study_planner_setups_user_program_idx').on(
      table.userId,
      table.programId,
    ),
    check(
      'study_planner_setups_daily_minutes_check',
      sql`${table.dailyMinutes} >= 30 AND ${table.dailyMinutes} <= 600`,
    ),
    check(
      'study_planner_setups_study_method_check',
      sql`${table.studyMethod} IN ('chop_suey', 'adobo')`,
    ),
    check(
      'study_planner_setups_study_technique_check',
      sql`${table.studyTechnique} IN ('pomodoro', 'normal')`,
    ),
    check(
      'study_planner_setups_pomodoro_focus_check',
      sql`${table.pomodoroFocusMinutes} >= 5 AND ${table.pomodoroFocusMinutes} <= 90`,
    ),
    check(
      'study_planner_setups_pomodoro_short_break_check',
      sql`${table.pomodoroShortBreakMinutes} >= 1 AND ${table.pomodoroShortBreakMinutes} <= 30`,
    ),
    check(
      'study_planner_setups_pomodoro_long_break_check',
      sql`${table.pomodoroLongBreakMinutes} >= 5 AND ${table.pomodoroLongBreakMinutes} <= 60`,
    ),
    check(
      'study_planner_setups_pomodoro_cycles_check',
      sql`${table.pomodoroCyclesBeforeLongBreak} >= 2 AND ${table.pomodoroCyclesBeforeLongBreak} <= 10`,
    ),
  ],
);

export const studyPlanItems = pgTable(
  'study_plan_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    programId: uuid('program_id')
      .notNull()
      .references(() => programs.id, { onDelete: 'cascade' }),
    subjectCode: text('subject_code').notNull(),
    title: text('title').notNull(),
    itemType: text('item_type').notNull().default('lesson'), // 'lesson' | 'practice' | 'flashcards' | 'mock_exam'
    scheduledDate: text('scheduled_date').notNull(), // YYYY-MM-DD (UTC+8)
    targetMinutes: integer('target_minutes').notNull().default(45),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    completionOverride: text('completion_override'), // 'complete' | 'incomplete' | null
    isAutoGenerated: boolean('is_auto_generated').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('study_plan_items_user_program_date_idx').on(
      table.userId,
      table.programId,
      table.scheduledDate,
    ),
  ],
);

export const studySessions = pgTable(
  'study_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    programId: uuid('program_id')
      .notNull()
      .references(() => programs.id, { onDelete: 'cascade' }),
    subjectCode: text('subject_code').notNull(),
    activityType: text('activity_type').notNull().default('lesson'), // 'lesson' | 'practice' | 'flashcards' | 'mock_exam'
    durationMinutes: integer('duration_minutes').notNull(),
    notes: text('notes'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('study_sessions_user_program_completed_idx').on(
      table.userId,
      table.programId,
      table.completedAt,
    ),
  ],
);

export const learningTimeSessions = pgTable(
  'learning_time_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    programId: uuid('program_id').references(() => programs.id, {
      onDelete: 'set null',
    }),
    subjectId: uuid('subject_id').references(() => subjects.id, {
      onDelete: 'set null',
    }),
    lessonId: uuid('lesson_id').references(() => lessons.id, {
      onDelete: 'set null',
    }),
    activityType: text('activity_type').notNull().default('lesson'),
    activityId: text('activity_id'),
    status: text('status').notNull().default('active'),
    idempotencyKey: text('idempotency_key'),
    startedAt: timestamp('started_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    lastHeartbeatAt: timestamp('last_heartbeat_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    pausedAt: timestamp('paused_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    activeSeconds: integer('active_seconds').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('learning_time_sessions_user_status_idx').on(
      table.userId,
      table.status,
    ),
    index('learning_time_sessions_user_started_idx').on(
      table.userId,
      table.startedAt,
    ),
    index('learning_time_sessions_user_program_started_idx').on(
      table.userId,
      table.programId,
      table.startedAt,
    ),
    uniqueIndex('learning_time_sessions_user_idempotency_idx')
      .on(table.userId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
    check(
      'learning_time_sessions_activity_type_check',
      sql`${table.activityType} IN ('lesson', 'practice', 'flashcards', 'review', 'other')`,
    ),
    check(
      'learning_time_sessions_status_check',
      sql`${table.status} IN ('active', 'paused', 'completed', 'expired', 'abandoned')`,
    ),
    check(
      'learning_time_sessions_active_seconds_check',
      sql`${table.activeSeconds} >= 0`,
    ),
  ],
);

export const studySessionEvents = pgTable(
  'study_session_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => learningTimeSessions.id, { onDelete: 'cascade' }),
    eventType: text('event_type').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    clientEventId: text('client_event_id'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
  },
  (table) => [
    index('study_session_events_session_occurred_idx').on(
      table.sessionId,
      table.occurredAt,
    ),
    uniqueIndex('study_session_events_session_client_event_idx')
      .on(table.sessionId, table.clientEventId)
      .where(sql`${table.clientEventId} IS NOT NULL`),
    check(
      'study_session_events_type_check',
      sql`${table.eventType} IN ('started', 'heartbeat', 'paused', 'resumed', 'stopped', 'expired')`,
    ),
  ],
);

export const learningMetricSnapshots = pgTable(
  'learning_metric_snapshots',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    programId: uuid('program_id')
      .notNull()
      .references(() => programs.id, { onDelete: 'cascade' }),
    snapshotDate: text('snapshot_date').notNull(),
    subjectId: uuid('subject_id').references(() => subjects.id, {
      onDelete: 'set null',
    }),
    engagementMetrics: jsonb('engagement_metrics')
      .$type<Record<string, unknown>>()
      .notNull(),
    coverageMetrics: jsonb('coverage_metrics')
      .$type<Record<string, unknown>>()
      .notNull(),
    masteryMetrics: jsonb('mastery_metrics')
      .$type<Record<string, unknown>>()
      .notNull(),
    readinessScore: integer('readiness_score'),
    confidenceLevel: text('confidence_level').notNull().default('low'),
    algorithmVersion: text('algorithm_version').notNull().default('v1'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('learning_metric_snapshots_user_program_date_idx').on(
      table.userId,
      table.programId,
      table.snapshotDate,
    ),
    index('learning_metric_snapshots_user_prog_algo_date_idx').on(
      table.userId,
      table.programId,
      table.algorithmVersion,
      table.snapshotDate,
    ),
    check(
      'learning_metric_snapshots_confidence_check',
      sql`${table.confidenceLevel} IN ('low', 'medium', 'high')`,
    ),
    check(
      'learning_metric_snapshots_readiness_check',
      sql`${table.readinessScore} IS NULL OR (${table.readinessScore} >= 0 AND ${table.readinessScore} <= 100)`,
    ),
  ],
);

export const learningRecommendations = pgTable(
  'learning_recommendations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    programId: uuid('program_id')
      .notNull()
      .references(() => programs.id, { onDelete: 'cascade' }),
    recommendationType: text('recommendation_type').notNull(),
    reasonCode: text('reason_code').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id').notNull(),
    priority: integer('priority').notNull().default(50),
    evidenceSnapshot: jsonb('evidence_snapshot')
      .$type<Record<string, unknown>>()
      .notNull(),
    status: text('status').notNull().default('active'),
    feedback: text('feedback'),
    feedbackNote: text('feedback_note'),
    algorithmVersion: text('algorithm_version').notNull().default('v1'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    index('learning_recommendations_user_prog_status_prio_idx').on(
      table.userId,
      table.programId,
      table.status,
      table.priority,
    ),
    index('learning_recommendations_dedupe_idx').on(
      table.userId,
      table.programId,
      table.reasonCode,
      table.targetId,
      table.status,
    ),
    check(
      'learning_recommendations_type_check',
      sql`${table.recommendationType} IN ('lesson', 'flashcards', 'practice', 'diagnostic', 'mixed_exam')`,
    ),
    check(
      'learning_recommendations_status_check',
      sql`${table.status} IN ('active', 'dismissed', 'completed', 'expired')`,
    ),
    check(
      'learning_recommendations_feedback_check',
      sql`${table.feedback} IS NULL OR ${table.feedback} IN ('useful', 'not_useful')`,
    ),
  ],
);

export const practiceAttempts = pgTable(
  'practice_attempts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    programId: uuid('program_id')
      .notNull()
      .references(() => programs.id, { onDelete: 'cascade' }),
    sourceType: text('source_type').notNull(),
    sourceId: uuid('source_id').notNull(),
    sourceTitle: text('source_title').notNull(),
    requestedQuestionCount: integer('requested_question_count').notNull(),
    questionCount: integer('question_count').notNull(),
    questionSnapshotJson: jsonb('question_snapshot_json')
      .$type<
        Array<{
          questionId: string;
          subjectId: string;
          subjectCode: string;
          type: string;
          prompt: string;
          diagramSvg: string | null;
          choices: string[];
          answerKey: string;
          explanation: string;
          detailedSolutionJson: string | null;
          groupKey?: string | null;
          groupOrder?: number | null;
          group?: QuestionGroupSnapshot | null;
        }>
      >()
      .notNull(),
    answersJson: jsonb('answers_json')
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    correctCount: integer('correct_count'),
    scorePercentage: integer('score_percentage'),
    status: text('status').notNull().default('in_progress'),
    timed: boolean('timed').notNull().default(false),
    durationSeconds: integer('duration_seconds'),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    startedAt: timestamp('started_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
  },
  (table) => [
    index('practice_attempts_user_program_started_idx').on(
      table.userId,
      table.programId,
      table.startedAt,
    ),
    check(
      'practice_attempts_source_type_check',
      sql`${table.sourceType} IN ('topic', 'lesson', 'diagnostic', 'random')`,
    ),
    check(
      'practice_attempts_status_check',
      sql`${table.status} IN ('in_progress', 'submitted', 'abandoned')`,
    ),
    check(
      'practice_attempts_counts_check',
      sql`${table.requestedQuestionCount} > 0 AND ${table.questionCount} > 0`,
    ),
    check(
      'practice_attempts_timer_check',
      sql`(${table.timed} = false AND ${table.durationSeconds} IS NULL AND ${table.expiresAt} IS NULL) OR (${table.timed} = true AND ${table.durationSeconds} > 0 AND ${table.expiresAt} IS NOT NULL)`,
    ),
  ],
);

export const chatRooms = pgTable(
  'chat_rooms',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    kind: text('kind').notNull(), // 'global' | 'dm' | 'group'
    slug: text('slug').unique(),
    dmKey: text('dm_key').unique(),
    name: text('name').notNull(),
    ownerUserId: uuid('owner_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      'chat_rooms_kind_check',
      sql`${table.kind} IN ('global', 'dm', 'group')`,
    ),
  ],
);

export const chatRoomMembers = pgTable(
  'chat_room_members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    roomId: uuid('room_id')
      .notNull()
      .references(() => chatRooms.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('accepted'), // 'pending' | 'accepted' | 'declined' | 'blocked'
    invitedByUserId: uuid('invited_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    lastReadAt: timestamp('last_read_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    joinedAt: timestamp('joined_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('chat_room_members_room_user_uidx').on(
      table.roomId,
      table.userId,
    ),
    check(
      'chat_room_members_status_check',
      sql`${table.status} IN ('pending', 'accepted', 'declined', 'blocked')`,
    ),
  ],
);

export const chatMessages = pgTable(
  'chat_messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    roomId: uuid('room_id')
      .notNull()
      .references(() => chatRooms.id, { onDelete: 'cascade' }),
    senderUserId: uuid('sender_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    body: text('body').notNull().default(''),
    imageObjectKey: text('image_object_key'),
    imageSizeBytes: integer('image_size_bytes'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('chat_messages_room_created_idx').on(table.roomId, table.createdAt),
    check(
      'chat_messages_content_check',
      sql`length(trim(${table.body})) > 0 OR ${table.imageObjectKey} IS NOT NULL`,
    ),
    check(
      'chat_messages_image_size_check',
      sql`${table.imageSizeBytes} IS NULL OR (${table.imageSizeBytes} > 0 AND ${table.imageSizeBytes} <= 5242880)`,
    ),
  ],
);
