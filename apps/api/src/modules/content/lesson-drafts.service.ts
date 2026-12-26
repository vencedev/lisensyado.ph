import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { and, eq, gt, inArray, isNull, lte, notInArray, or, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { DRIZZLE_DB } from '../../db/db.module.js';
import type { Database, DatabaseTransaction } from '../../db/index.js';
import { StorageService } from '../../common/storage.service.js';
import { matchesImageSignature } from '../../common/image-upload.js';
import {
  assessmentItemLocks,
  lessonDrafts,
  lessonAssets,
  lessonAssessmentItems,
  lessonEditorLocks,
  lessons,
  questions,
  flashcards,
  subjects,
  users,
} from '../../db/schema.js';
import {
  normalizeEmbeddedLessonDocument,
  parseDetailedSolutionJson,
} from './content.service.js';
import type {
  CreateLessonDraftDto,
  LessonDraftDto,
  LessonEditorLockDto,
  LessonAssetUploadRequestDto,
  LessonAssetUploadUrlDto,
  SaveLessonDraftDto,
} from './content.dto.js';

const LOCK_TTL_MS = 10 * 60 * 1000;

type DraftLessonRecord = {
  id: string;
  subjectId: string;
  title: string;
  summary: string;
  bodyMarkdown: string;
  isFreePreview: boolean;
  estimatedMinutes: number;
  sortOrder: number;
  documentObjectKey: string | null;
  isPublished: boolean;
};

type DraftQuestionRow = Pick<
  typeof questions.$inferSelect,
  | 'sourceItemId'
  | 'type'
  | 'prompt'
  | 'diagramSvg'
  | 'tagsJson'
  | 'choicesJson'
  | 'answerKey'
  | 'explanation'
  | 'detailedSolutionJson'
  | 'groupKey'
  | 'groupOrder'
  | 'groupJson'
>;
type DraftFlashcardRow = Pick<
  typeof flashcards.$inferSelect,
  'sourceItemId' | 'front' | 'back'
>;

export function assertAssessmentItemProgramScope(
  itemType: 'question' | 'flashcard',
  lessonProgramId: string,
  itemProgramId: string,
): void {
  if (lessonProgramId !== itemProgramId) {
    throw new ConflictException(
      `A linked ${itemType} must belong to the same Program as its lesson.`,
    );
  }
}

export function assertQuestionBlocksArePublishable(
  document: Record<string, unknown>,
  questionsToPublish: ReadonlyArray<{ sourceItemId: string }>,
): void {
  const questionKeys = new Set(
    questionsToPublish.map((question) => question.sourceItemId),
  );
  const blocks = Array.isArray(document.blocks) ? document.blocks : [];
  const issues: string[] = [];
  let questionNumber = 0;

  for (const raw of blocks) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const block = raw as Record<string, unknown>;
    if (block.type !== 'question') continue;
    questionNumber += 1;
    if (typeof block.questionId === 'string' && block.questionId.trim()) {
      continue;
    }
    const itemKey =
      typeof block.itemKey === 'string' ? block.itemKey.trim() : '';
    if (!itemKey || !questionKeys.has(itemKey)) {
      const missing: string[] = [];
      const prompt =
        typeof block.prompt === 'string' ? block.prompt.trim() : '';
      const answerKey =
        typeof block.answerKey === 'string' ? block.answerKey.trim() : '';
      const explanation =
        typeof block.explanation === 'string' ? block.explanation.trim() : '';
      const qType = block.questionType;
      const choices = Array.isArray(block.choices)
        ? block.choices.map((c) => (typeof c === 'string' ? c.trim() : ''))
        : [];
      if (prompt.length < 3) missing.push('Problem (min 3 chars)');
      if (!answerKey) missing.push('Correct answer');
      if (explanation.length < 2) missing.push('Explanation (min 2 chars)');
      if (
        qType === 'mcq' &&
        (choices.length < 2 || choices.some((choice) => !choice))
      ) {
        missing.push('at least 2 non-empty Choices');
      }
      issues.push(
        missing.length > 0
          ? `Question #${questionNumber} is missing: ${missing.join(', ')}`
          : `Question #${questionNumber} has invalid or duplicate question content`,
      );
    }
  }

  if (issues.length > 0) {
    throw new BadRequestException(
      `Every lesson question block must include valid question content before publishing. ${issues.join('; ')}.`,
    );
  }
}

export function sanitizePublishedLessonDocument(
  document: Record<string, unknown>,
): Record<string, unknown> {
  const blocks = Array.isArray(document.blocks) ? document.blocks : [];
  const linkedGroups = new Set<string>();
  return {
    ...document,
    blocks: blocks.flatMap((raw) => {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
      const block = raw as Record<string, unknown>;
      if (block.type === 'question') {
        if (typeof block.groupId === 'string') linkedGroups.add(block.groupId);
        return [
          {
            ...(typeof block.groupId === 'string'
              ? { groupId: block.groupId }
              : {}),
            ...(typeof block.assetId === 'string'
              ? {
                  assetId: block.assetId,
                  imageAlt:
                    typeof block.imageAlt === 'string' ? block.imageAlt : '',
                  ...(typeof block.imageCaption === 'string'
                    ? { imageCaption: block.imageCaption }
                    : {}),
                }
              : {}),
            id: block.id,
            type: block.type,
            ...(typeof block.questionId === 'string'
              ? { questionId: block.questionId }
              : {}),
            ...(typeof block.itemKey === 'string'
              ? { itemKey: block.itemKey }
              : {}),
          },
        ];
      }
      if (block.type === 'flashcard') {
        return [
          {
            id: block.id,
            type: block.type,
            ...(typeof block.flashcardId === 'string'
              ? { flashcardId: block.flashcardId }
              : {}),
            ...(typeof block.itemKey === 'string'
              ? { itemKey: block.itemKey }
              : {}),
          },
        ];
      }
      return [block];
    }),
    questions: [],
    flashcards: [],
    // Only the student-facing fields of referenced groups may leave the draft.
    questionGroups: (Array.isArray(document.questionGroups)
      ? document.questionGroups
      : []
    ).flatMap((raw) => {
      if (!raw || typeof raw.id !== 'string' || !linkedGroups.has(raw.id))
        return [];
      return [
        {
          id: raw.id,
          label: typeof raw.label === 'string' ? raw.label : raw.id,
          stem: typeof raw.stem === 'string' ? raw.stem : '',
          ...(typeof raw.pastBoardExamLabel === 'string' &&
          raw.pastBoardExamLabel.trim()
            ? { pastBoardExamLabel: raw.pastBoardExamLabel.trim() }
            : {}),
          ...(typeof raw.image?.assetId === 'string'
            ? {
                image: {
                  assetId: raw.image.assetId,
                  alt: typeof raw.image.alt === 'string' ? raw.image.alt : '',
                  ...(typeof raw.image.caption === 'string'
                    ? { caption: raw.image.caption }
                    : {}),
                },
              }
            : {}),
        },
      ];
    }),
  };
}

export function hydrateDraftAssessmentBlocks(
  document: Record<string, unknown>,
  questionRows: DraftQuestionRow[],
  flashcardRows: DraftFlashcardRow[],
): Record<string, unknown> {
  const blocks = Array.isArray(document.blocks) ? document.blocks : [];
  const questionsByKey = new Map(
    questionRows.flatMap((question): [string, DraftQuestionRow][] =>
      question.sourceItemId
        ? [[question.sourceItemId, question]]
        : [],
    ),
  );
  const flashcardsByKey = new Map(
    flashcardRows.flatMap((flashcard): [string, DraftFlashcardRow][] =>
      flashcard.sourceItemId
        ? [[flashcard.sourceItemId, flashcard]]
        : [],
    ),
  );
  const questionGroups = new Map<string, unknown>();
  if (Array.isArray(document.questionGroups)) {
    for (const raw of document.questionGroups) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
      const group = raw as Record<string, unknown>;
      if (typeof group.id === 'string') questionGroups.set(group.id, group);
    }
  }
  for (const question of questionRows) {
    if (question.groupKey && question.groupJson) {
      questionGroups.set(question.groupKey, question.groupJson);
    }
  }

  return {
    ...document,
    blocks: blocks.map((raw) => {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
      const block = raw as Record<string, unknown>;
      if (typeof block.itemKey !== 'string') return raw;
      if (block.type === 'question') {
        const question = questionsByKey.get(block.itemKey);
        if (!question) return raw;
        return {
          ...block,
          questionType: question.type,
          ...(question.groupKey ? { groupId: question.groupKey } : {}),
          ...(question.groupOrder !== null
            ? { order: question.groupOrder }
            : {}),
          tags: question.tagsJson ? JSON.parse(question.tagsJson) : [],
          prompt: question.prompt,
          diagramSvg: question.diagramSvg ?? '',
          choices: question.choicesJson ? JSON.parse(question.choicesJson) : [],
          answerKey: question.answerKey,
          explanation: question.explanation,
          ...(question.detailedSolutionJson
            ? {
                detailedSolution: parseDetailedSolutionJson(
                  question.detailedSolutionJson,
                ),
              }
            : {}),
        };
      }
      if (block.type === 'flashcard') {
        const flashcard = flashcardsByKey.get(block.itemKey);
        if (!flashcard) return raw;
        return {
          ...block,
          front: flashcard.front,
          back: flashcard.back,
        };
      }
      return raw;
    }),
    ...(questionGroups.size > 0
      ? { questionGroups: [...questionGroups.values()] }
      : {}),
  };
}

@Injectable()
export class LessonDraftsService {
  private readonly logger = new Logger(LessonDraftsService.name);

  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database | null,
    private readonly storage: StorageService,
  ) {}

  private requireDb(): Database {
    if (!this.db) {
      throw new ServiceUnavailableException('Database is not configured');
    }
    return this.db;
  }

  async createDraft(
    dto: CreateLessonDraftDto,
    userId: string,
  ): Promise<LessonDraftDto> {
    const db = this.requireDb();
    const [subject] = await db
      .select({
        id: subjects.id,
        code: subjects.code,
      })
      .from(subjects)
      .where(eq(subjects.id, dto.subjectId))
      .limit(1);
    if (!subject) throw new NotFoundException('Topic not found');

    const lessonId = randomUUID();
    const document = dto.document
      ? normalizeEmbeddedLessonDocument(dto.document).document
      : { title: dto.title.trim(), blocks: [] };
    await this.assertManagedMedia(lessonId, document, false);
    const objectKey = `lesson-drafts/${lessonId}/${randomUUID()}.json`;
    await this.storeDocument(objectKey, document);

    try {
      await db.transaction(async (tx) => {
        await tx.insert(lessons).values({
          id: lessonId,
          subjectId: dto.subjectId,
          title: dto.title.trim(),
          summary: dto.summary.trim(),
          bodyMarkdown: dto.bodyMarkdown.trim(),
          isPublished: false,
          isFreePreview: dto.isFreePreview ?? false,
          estimatedMinutes: dto.estimatedMinutes ?? 20,
          sortOrder: dto.sortOrder ?? 0,
        });
        await tx.insert(lessonDrafts).values({
          lessonId,
          subjectId: dto.subjectId,
          title: dto.title.trim(),
          summary: dto.summary.trim(),
          bodyMarkdown: dto.bodyMarkdown.trim(),
          documentObjectKey: objectKey,
          isFreePreview: dto.isFreePreview ?? false,
          estimatedMinutes: dto.estimatedMinutes ?? 20,
          sortOrder: dto.sortOrder ?? 0,
          updatedBy: userId,
        });
        await tx.insert(lessonEditorLocks).values({
          lessonId,
          holderUserId: userId,
          expiresAt: new Date(Date.now() + LOCK_TTL_MS),
        });
      });
    } catch (error) {
      await this.cleanupStoredObject(objectKey);
      throw error;
    }

    return this.getDraft(lessonId, userId);
  }

  async acquireLessonLock(
    lessonId: string,
    userId: string,
  ): Promise<LessonEditorLockDto> {
    const db = this.requireDb();
    await this.requireLesson(lessonId);
    const now = new Date();
    const [lock] = await db
      .insert(lessonEditorLocks)
      .values({
        lessonId,
        holderUserId: userId,
        expiresAt: new Date(now.getTime() + LOCK_TTL_MS),
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: lessonEditorLocks.lessonId,
        set: {
          holderUserId: userId,
          expiresAt: new Date(now.getTime() + LOCK_TTL_MS),
          updatedAt: now,
        },
        setWhere: or(
          eq(lessonEditorLocks.holderUserId, userId),
          lte(lessonEditorLocks.expiresAt, now),
        ),
      })
      .returning({ lessonId: lessonEditorLocks.lessonId });

    return lock
      ? this.lessonLockStatus(lessonId, userId)
      : this.lessonLockStatus(lessonId, userId);
  }

  async renewLessonLock(
    lessonId: string,
    userId: string,
  ): Promise<LessonEditorLockDto> {
    const db = this.requireDb();
    const now = new Date();
    const updated = await db
      .update(lessonEditorLocks)
      .set({
        expiresAt: new Date(now.getTime() + LOCK_TTL_MS),
        updatedAt: now,
      })
      .where(
        and(
          eq(lessonEditorLocks.lessonId, lessonId),
          eq(lessonEditorLocks.holderUserId, userId),
          gt(lessonEditorLocks.expiresAt, now),
        ),
      )
      .returning({ lessonId: lessonEditorLocks.lessonId });
    if (updated.length === 0) {
      return this.lessonLockStatus(lessonId, userId);
    }
    return this.lessonLockStatus(lessonId, userId);
  }

  async releaseLessonLock(lessonId: string, userId: string): Promise<void> {
    await this.requireDb()
      .delete(lessonEditorLocks)
      .where(
        and(
          eq(lessonEditorLocks.lessonId, lessonId),
          eq(lessonEditorLocks.holderUserId, userId),
        ),
      );
  }

  async acquireAssessmentLock(
    itemType: 'question' | 'flashcard',
    itemId: string,
    userId: string,
  ): Promise<LessonEditorLockDto> {
    const db = this.requireDb();
    if (itemType === 'question') {
      const [item] = await db
        .select({ id: questions.id })
        .from(questions)
        .where(and(eq(questions.id, itemId), sql`${questions.retiredAt} IS NULL`))
        .limit(1);
      if (!item) throw new NotFoundException('Question not found');
    } else {
      const [item] = await db
        .select({ id: flashcards.id })
        .from(flashcards)
        .where(
          and(eq(flashcards.id, itemId), sql`${flashcards.retiredAt} IS NULL`),
        )
        .limit(1);
      if (!item) throw new NotFoundException('Flashcard not found');
    }

    const now = new Date();
    const lock = await db
      .insert(assessmentItemLocks)
      .values({
        itemType,
        itemId,
        holderUserId: userId,
        expiresAt: new Date(now.getTime() + LOCK_TTL_MS),
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [assessmentItemLocks.itemType, assessmentItemLocks.itemId],
        set: {
          holderUserId: userId,
          expiresAt: new Date(now.getTime() + LOCK_TTL_MS),
          updatedAt: now,
        },
        setWhere: or(
          eq(assessmentItemLocks.holderUserId, userId),
          lte(assessmentItemLocks.expiresAt, now),
        ),
      })
      .returning({ itemId: assessmentItemLocks.itemId });

    if (lock.length > 0) {
      const [current] = await db
        .select({ expiresAt: assessmentItemLocks.expiresAt })
        .from(assessmentItemLocks)
        .where(
          and(
            eq(assessmentItemLocks.itemType, itemType),
            eq(assessmentItemLocks.itemId, itemId),
          ),
        )
        .limit(1);
      return {
        acquired: true,
        lockOwner: null,
        lockExpiresAt: current?.expiresAt.toISOString() ?? null,
      };
    }
    const [current] = await db
      .select({
        lockOwner: users.nickname,
        fullName: users.fullName,
        lockExpiresAt: assessmentItemLocks.expiresAt,
      })
      .from(assessmentItemLocks)
      .innerJoin(users, eq(assessmentItemLocks.holderUserId, users.id))
      .where(
        and(
          eq(assessmentItemLocks.itemType, itemType),
          eq(assessmentItemLocks.itemId, itemId),
        ),
      )
      .limit(1);
    return {
      acquired: false,
      lockOwner: current?.lockOwner || current?.fullName || null,
      lockExpiresAt: current?.lockExpiresAt.toISOString() ?? null,
    };
  }

  async releaseAssessmentLock(
    itemType: 'question' | 'flashcard',
    itemId: string,
    userId: string,
  ): Promise<void> {
    await this.requireDb()
      .delete(assessmentItemLocks)
      .where(
        and(
          eq(assessmentItemLocks.itemType, itemType),
          eq(assessmentItemLocks.itemId, itemId),
          eq(assessmentItemLocks.holderUserId, userId),
        ),
      );
  }

  async createAssetUploadUrl(
    lessonId: string,
    userId: string,
    dto: LessonAssetUploadRequestDto,
  ): Promise<LessonAssetUploadUrlDto> {
    await this.requireOwnedLessonLock(lessonId, userId);
    const allowedTypes: Record<string, string[]> = {
      image: ['image/jpeg', 'image/png', 'image/webp'],
      video: ['video/mp4'],
      caption: ['text/vtt'],
    };
    if (!allowedTypes[dto.type]?.includes(dto.contentType)) {
      throw new BadRequestException('Unsupported lesson asset file type.');
    }
    if (
      !Number.isSafeInteger(dto.contentLength) ||
      dto.contentLength < 1 ||
      dto.contentLength > 2_147_483_647
    ) {
      throw new BadRequestException('Lesson asset size is invalid.');
    }
    const extension = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'video/mp4': 'mp4',
      'text/vtt': 'vtt',
    }[dto.contentType];
    if (!extension) throw new BadRequestException('Unsupported lesson asset.');

    const assetId = randomUUID();
    const objectKey = `lesson-assets/${lessonId}/${assetId}.${extension}`;
    const uploadUrl = await this.storage.createPresignedUploadUrl(
      objectKey,
      dto.contentType,
      300,
      dto.contentLength,
    );
    await this.requireDb().insert(lessonAssets).values({
      id: assetId,
      lessonId,
      type: dto.type,
      title: dto.title.trim(),
      objectKey,
      contentType: dto.contentType,
      contentLength: dto.contentLength,
      uploadedBy: userId,
    });
    return { assetId, objectKey, uploadUrl };
  }

  async getDraft(lessonId: string, userId: string): Promise<LessonDraftDto> {
    const db = this.requireDb();
    const lesson = await this.requireLesson(lessonId);
    let [draft] = await db
      .select()
      .from(lessonDrafts)
      .where(eq(lessonDrafts.lessonId, lessonId))
      .limit(1);

    if (!draft) {
      const sourceDocument = lesson.documentObjectKey
        ? await this.readDocument(lesson.documentObjectKey)
        : { title: lesson.title, blocks: [] };
      const document = await this.hydrateAssessmentBlocks(
        lessonId,
        sourceDocument,
      );
      const objectKey = `lesson-drafts/${lessonId}/${randomUUID()}.json`;
      await this.storeDocument(objectKey, document);
      await db
        .insert(lessonDrafts)
        .values({
          lessonId,
          subjectId: lesson.subjectId,
          title: lesson.title,
          summary: lesson.summary,
          bodyMarkdown: lesson.bodyMarkdown,
          documentObjectKey: objectKey,
          isFreePreview: lesson.isFreePreview,
          estimatedMinutes: lesson.estimatedMinutes,
          sortOrder: lesson.sortOrder,
          updatedBy: userId,
        })
        .onConflictDoNothing();
      [draft] = await db
        .select()
        .from(lessonDrafts)
        .where(eq(lessonDrafts.lessonId, lessonId))
        .limit(1);
    }

    if (!draft) throw new ServiceUnavailableException('Lesson draft unavailable');
    const document = draft.documentObjectKey
      ? await this.readDocument(draft.documentObjectKey)
      : { title: draft.title, blocks: [] };
    const lock = await this.lessonLockStatus(lessonId, userId);
    return {
      lesson: {
        id: lesson.id,
        subjectId: draft.subjectId,
        title: draft.title,
        summary: draft.summary,
        bodyMarkdown: draft.bodyMarkdown,
        isFreePreview: draft.isFreePreview,
        estimatedMinutes: draft.estimatedMinutes,
        sortOrder: draft.sortOrder,
        isPublished: lesson.isPublished,
      },
      document,
      version: draft.version,
      updatedAt: draft.updatedAt.toISOString(),
      lockAcquired: lock.acquired,
      lockOwner: lock.lockOwner,
      lockExpiresAt: lock.lockExpiresAt,
    };
  }

  async stageLessonUpdate(
    lessonId: string,
    userId: string,
    dto: {
      title: string;
      summary: string;
      bodyMarkdown: string;
      estimatedMinutes?: number;
      subjectId?: string;
      sortOrder?: number;
    },
  ): Promise<LessonDraftDto> {
    await this.requireOwnedLessonLock(lessonId, userId);
    const current = await this.getDraft(lessonId, userId);
    return this.saveDraft(lessonId, userId, {
      version: current.version,
      subjectId: dto.subjectId ?? current.lesson.subjectId,
      title: dto.title,
      summary: dto.summary,
      bodyMarkdown: dto.bodyMarkdown,
      isFreePreview: current.lesson.isFreePreview,
      estimatedMinutes: dto.estimatedMinutes ?? current.lesson.estimatedMinutes,
      sortOrder: dto.sortOrder ?? current.lesson.sortOrder,
      document: current.document,
    });
  }

  async stageEmbeddedDocument(
    lessonId: string,
    userId: string,
    document: Record<string, unknown>,
  ): Promise<LessonDraftDto> {
    await this.requireOwnedLessonLock(lessonId, userId);
    const current = await this.getDraft(lessonId, userId);
    return this.saveDraft(lessonId, userId, {
      version: current.version,
      subjectId: current.lesson.subjectId,
      title: current.lesson.title,
      summary: current.lesson.summary,
      bodyMarkdown: current.lesson.bodyMarkdown,
      isFreePreview: current.lesson.isFreePreview,
      estimatedMinutes: current.lesson.estimatedMinutes,
      sortOrder: current.lesson.sortOrder,
      document,
    });
  }

  async saveDraft(
    lessonId: string,
    userId: string,
    dto: SaveLessonDraftDto,
  ): Promise<LessonDraftDto> {
    const db = this.requireDb();
    await this.requireOwnedLessonLock(lessonId, userId);
    const [current] = await db
      .select()
      .from(lessonDrafts)
      .where(eq(lessonDrafts.lessonId, lessonId))
      .limit(1);
    if (!current) throw new NotFoundException('Lesson draft not found');
    if (current.version !== dto.version) {
      throw new ConflictException(
        'This draft changed in another session. Reload before saving.',
      );
    }
    await this.requireSubject(dto.subjectId);

    const normalized = normalizeEmbeddedLessonDocument(dto.document);
    await this.assertManagedMedia(lessonId, normalized.document, false);
    const objectKey = `lesson-drafts/${lessonId}/${randomUUID()}.json`;
    await this.storeDocument(objectKey, normalized.document);

    let saved = false;
    try {
      await db.transaction(async (tx) => {
        await this.requireOwnedLessonLock(lessonId, userId, tx);
        const updated = await tx
          .update(lessonDrafts)
          .set({
            subjectId: dto.subjectId,
            title: dto.title.trim(),
            summary: dto.summary.trim(),
            bodyMarkdown: dto.bodyMarkdown.trim(),
            documentObjectKey: objectKey,
            isFreePreview: dto.isFreePreview,
            estimatedMinutes: dto.estimatedMinutes,
            sortOrder: dto.sortOrder,
            updatedBy: userId,
            version: sql`${lessonDrafts.version} + 1`,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(lessonDrafts.lessonId, lessonId),
              eq(lessonDrafts.version, dto.version),
            ),
          )
          .returning({ version: lessonDrafts.version });
        if (updated.length === 0) {
          throw new ConflictException(
            'This draft changed in another session. Reload before saving.',
          );
        }
        saved = true;
      });
    } finally {
      if (!saved) await this.cleanupStoredObject(objectKey);
    }

    await this.cleanupStoredObject(current.documentObjectKey);
    return this.getDraft(lessonId, userId);
  }

  async publishDraft(
    lessonId: string,
    userId: string,
    version: number,
  ): Promise<LessonDraftDto['lesson']> {
    const db = this.requireDb();
    await this.requireOwnedLessonLock(lessonId, userId);
    const [draft] = await db
      .select()
      .from(lessonDrafts)
      .where(eq(lessonDrafts.lessonId, lessonId))
      .limit(1);
    if (!draft) throw new NotFoundException('Lesson draft not found');
    if (draft.version !== version) {
      throw new ConflictException(
        'This draft changed in another session. Reload before publishing.',
      );
    }
    const draftKey = draft.documentObjectKey;
    if (!draftKey) {
      throw new ConflictException('Save the lesson draft before publishing.');
    }
    const normalized = normalizeEmbeddedLessonDocument(
      await this.readDocument(draftKey),
    );
    assertQuestionBlocksArePublishable(
      normalized.document,
      normalized.questions,
    );
    const document = normalized.document;
    const publishedDocument = sanitizePublishedLessonDocument(document);
    const referencedAssetIds = await this.assertManagedMedia(
      lessonId,
      publishedDocument,
      true,
    );
    const newObjectKey = `lesson-documents/${lessonId}/${randomUUID()}.json`;
    await this.storeDocument(newObjectKey, publishedDocument);
    const [previous] = await db
      .select({ documentObjectKey: lessons.documentObjectKey })
      .from(lessons)
      .where(eq(lessons.id, lessonId))
      .limit(1);

    let published = false;
    try {
      await db.transaction(async (tx) => {
        await this.requireOwnedLessonLock(lessonId, userId, tx);
        await this.publishAssessmentLinks(
          tx,
          lessonId,
          draft.subjectId,
          draft.isFreePreview,
          document,
        );
        if (referencedAssetIds.length > 0) {
          await tx
            .update(lessonAssets)
            .set({ isPublished: true })
            .where(
              and(
                eq(lessonAssets.lessonId, lessonId),
                inArray(lessonAssets.id, referencedAssetIds),
              ),
            );
        }
        const [updated] = await tx
          .update(lessons)
          .set({
            subjectId: draft.subjectId,
            title: draft.title,
            summary: draft.summary,
            bodyMarkdown: draft.bodyMarkdown,
            documentObjectKey: newObjectKey,
            isFreePreview: draft.isFreePreview,
            estimatedMinutes: draft.estimatedMinutes,
            sortOrder: draft.sortOrder,
            isPublished: true,
          })
          .where(eq(lessons.id, lessonId))
          .returning({ id: lessons.id });
        if (!updated) throw new NotFoundException('Lesson not found');
        // A save from another tab can finish while the media is being verified.
        const [consumed] = await tx
          .delete(lessonDrafts)
          .where(
            and(
              eq(lessonDrafts.lessonId, lessonId),
              eq(lessonDrafts.version, version),
              eq(lessonDrafts.documentObjectKey, draftKey),
            ),
          )
          .returning({ lessonId: lessonDrafts.lessonId });
        if (!consumed) {
          throw new ConflictException(
            'The draft changed during publication. Reload before publishing.',
          );
        }
        await tx
          .delete(lessonEditorLocks)
          .where(
            and(
              eq(lessonEditorLocks.lessonId, lessonId),
              eq(lessonEditorLocks.holderUserId, userId),
            ),
          );
        published = true;
      });
    } finally {
      if (!published) await this.cleanupStoredObject(newObjectKey);
    }

    await this.cleanupStoredObject(draft.documentObjectKey);
    if (previous?.documentObjectKey) {
      await this.cleanupStoredObject(previous.documentObjectKey);
    }
    return {
      id: lessonId,
      subjectId: draft.subjectId,
      title: draft.title,
      summary: draft.summary,
      bodyMarkdown: draft.bodyMarkdown,
      isFreePreview: draft.isFreePreview,
      estimatedMinutes: draft.estimatedMinutes,
      sortOrder: draft.sortOrder,
      isPublished: true,
    };
  }

  private async hydrateAssessmentBlocks(
    lessonId: string,
    document: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const blocks = Array.isArray(document.blocks) ? document.blocks : [];
    const questionKeys = new Set<string>();
    const flashcardKeys = new Set<string>();
    for (const raw of blocks) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
      const block = raw as Record<string, unknown>;
      if (typeof block.itemKey !== 'string') continue;
      if (block.type === 'question') questionKeys.add(block.itemKey);
      if (block.type === 'flashcard') flashcardKeys.add(block.itemKey);
    }

    if (questionKeys.size === 0 && flashcardKeys.size === 0) return document;

    const db = this.requireDb();
    const questionRows =
      questionKeys.size > 0
        ? await db
            .select({
              sourceItemId: questions.sourceItemId,
              type: questions.type,
              prompt: questions.prompt,
              diagramSvg: questions.diagramSvg,
              tagsJson: questions.tagsJson,
              choicesJson: questions.choicesJson,
              answerKey: questions.answerKey,
              explanation: questions.explanation,
              detailedSolutionJson: questions.detailedSolutionJson,
              groupKey: questions.groupKey,
              groupOrder: questions.groupOrder,
              groupJson: questions.groupJson,
            })
            .from(questions)
            .where(
              and(
                eq(questions.sourceLessonId, lessonId),
                inArray(questions.sourceItemId, [...questionKeys]),
                isNull(questions.retiredAt),
              ),
            )
        : [];
    const flashcardRows =
      flashcardKeys.size > 0
        ? await db
            .select({
              sourceItemId: flashcards.sourceItemId,
              front: flashcards.front,
              back: flashcards.back,
            })
            .from(flashcards)
            .where(
              and(
                eq(flashcards.sourceLessonId, lessonId),
                inArray(flashcards.sourceItemId, [...flashcardKeys]),
                isNull(flashcards.retiredAt),
              ),
            )
        : [];
    return hydrateDraftAssessmentBlocks(document, questionRows, flashcardRows);
  }

  private async requireLesson(lessonId: string): Promise<DraftLessonRecord> {
    const [lesson] = await this.requireDb()
      .select({
        id: lessons.id,
        subjectId: lessons.subjectId,
        subjectCode: subjects.code,
        title: lessons.title,
        summary: lessons.summary,
        bodyMarkdown: lessons.bodyMarkdown,
        isFreePreview: lessons.isFreePreview,
        estimatedMinutes: lessons.estimatedMinutes,
        sortOrder: lessons.sortOrder,
        documentObjectKey: lessons.documentObjectKey,
        isPublished: lessons.isPublished,
      })
      .from(lessons)
      .innerJoin(subjects, eq(lessons.subjectId, subjects.id))
      .where(eq(lessons.id, lessonId))
      .limit(1);
    if (!lesson) throw new NotFoundException('Lesson not found');
    return lesson;
  }

  private async publishAssessmentLinks(
    tx: DatabaseTransaction,
    lessonId: string,
    subjectId: string,
    isFreePreview: boolean,
    document: Record<string, unknown>,
  ): Promise<void> {
    const normalized = normalizeEmbeddedLessonDocument(document);
    const [targetSubject] = await tx
      .select({ programId: subjects.programId })
      .from(subjects)
      .where(eq(subjects.id, subjectId))
      .limit(1);
    if (!targetSubject) throw new NotFoundException('Topic not found');
    const groupById = new Map(
      normalized.questionGroups.map((group) => [group.id, group]),
    );
    for (const group of groupById.values()) {
      if (group.image?.assetId) {
        group.image.url =
          '/learning/lessons/' +
          encodeURIComponent(lessonId) +
          '/assets/' +
          encodeURIComponent(group.image.assetId);
      }
    }
    const questionIds = new Map<string, string>();
    for (const question of normalized.questions) {
      const groupJson = question.groupId
        ? (groupById.get(question.groupId) ?? null)
        : null;
      const [saved] = await tx
        .insert(questions)
        .values({
          subjectId,
          type: question.type,
          prompt: question.prompt,
          diagramSvg: question.diagram || null,
          tagsJson: question.tags.length ? JSON.stringify(question.tags) : null,
          choicesJson:
            question.type === 'mcq' ? JSON.stringify(question.choices) : null,
          answerKey: question.answerKey,
          explanation: question.explanation,
          detailedSolutionJson: question.detailedSolution
            ? JSON.stringify(question.detailedSolution)
            : null,
          groupKey: question.groupId ?? null,
          groupOrder: question.order ?? null,
          groupJson,
          isFreePreview,
          sourceLessonId: lessonId,
          sourceItemId: question.sourceItemId,
        })
        .onConflictDoUpdate({
          target: [questions.sourceLessonId, questions.sourceItemId],
          set: {
            subjectId: sql`excluded.subject_id`,
            type: sql`excluded.type`,
            prompt: sql`excluded.prompt`,
            diagramSvg: sql`excluded.diagram_svg`,
            tagsJson: sql`excluded.tags_json`,
            choicesJson: sql`excluded.choices_json`,
            answerKey: sql`excluded.answer_key`,
            explanation: sql`excluded.explanation`,
            detailedSolutionJson: sql`excluded.detailed_solution_json`,
            groupKey: sql`excluded.group_key`,
            groupOrder: sql`excluded.group_order`,
            groupJson: sql`excluded.group_json`,
            isFreePreview: sql`excluded.is_free_preview`,
            version: sql`${questions.version} + CASE WHEN
              ${questions.subjectId} IS DISTINCT FROM excluded.subject_id OR
              ${questions.type} IS DISTINCT FROM excluded.type OR
              ${questions.prompt} IS DISTINCT FROM excluded.prompt OR
              ${questions.diagramSvg} IS DISTINCT FROM excluded.diagram_svg OR
              ${questions.tagsJson} IS DISTINCT FROM excluded.tags_json OR
              ${questions.choicesJson} IS DISTINCT FROM excluded.choices_json OR
              ${questions.answerKey} IS DISTINCT FROM excluded.answer_key OR
              ${questions.explanation} IS DISTINCT FROM excluded.explanation OR
              ${questions.detailedSolutionJson} IS DISTINCT FROM excluded.detailed_solution_json OR
              ${questions.groupKey} IS DISTINCT FROM excluded.group_key OR
              ${questions.groupOrder} IS DISTINCT FROM excluded.group_order OR
              ${questions.groupJson} IS DISTINCT FROM excluded.group_json OR
              ${questions.isFreePreview} IS DISTINCT FROM excluded.is_free_preview
              THEN 1 ELSE 0 END`,
          },
        })
        .returning({ id: questions.id, retiredAt: questions.retiredAt });
      if (!saved || saved.retiredAt) {
        throw new ConflictException(
          'A retired question cannot be republished from this lesson draft.',
        );
      }
      questionIds.set(question.sourceItemId, saved.id);
    }

    const flashcardIds = new Map<string, string>();
    for (const [sortOrder, flashcard] of normalized.flashcards.entries()) {
      const [saved] = await tx
        .insert(flashcards)
        .values({
          subjectId,
          front: flashcard.front,
          back: flashcard.back,
          isFreePreview,
          sortOrder,
          sourceLessonId: lessonId,
          sourceItemId: flashcard.sourceItemId,
        })
        .onConflictDoUpdate({
          target: [flashcards.sourceLessonId, flashcards.sourceItemId],
          set: {
            subjectId: sql`excluded.subject_id`,
            front: sql`excluded.front`,
            back: sql`excluded.back`,
            isFreePreview: sql`excluded.is_free_preview`,
            sortOrder: sql`excluded.sort_order`,
          },
        })
        .returning({ id: flashcards.id, retiredAt: flashcards.retiredAt });
      if (!saved || saved.retiredAt) {
        throw new ConflictException(
          'A retired flashcard cannot be republished from this lesson draft.',
        );
      }
      flashcardIds.set(flashcard.sourceItemId, saved.id);
    }

    const links: Array<{
      itemType: 'question' | 'flashcard';
      questionId: string | null;
      flashcardId: string | null;
      blockId: string | null;
    }> = [];
    const blocks = Array.isArray(document.blocks) ? document.blocks : [];
    const questionBlocks = new Set<string>();
    const flashcardBlocks = new Set<string>();
    for (const raw of blocks) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
      const block = raw as Record<string, unknown>;
      if (block.type === 'question') {
        let id =
          typeof block.questionId === 'string'
            ? block.questionId
            : typeof block.itemKey === 'string'
              ? questionIds.get(block.itemKey)
              : undefined;
        if (id && typeof block.questionId === 'string') {
          if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
            throw new ConflictException('A linked question reference is invalid.');
          }
          const [linked] = await tx
            .select({
              id: questions.id,
              retiredAt: questions.retiredAt,
              programId: subjects.programId,
            })
            .from(questions)
            .innerJoin(subjects, eq(questions.subjectId, subjects.id))
            .where(eq(questions.id, id))
            .limit(1);
          if (!linked || linked.retiredAt) {
            throw new ConflictException('A linked question is unavailable.');
          }
          assertAssessmentItemProgramScope(
            'question',
            targetSubject.programId,
            linked.programId,
          );
          id = linked.id;
        }
        if (!id || questionBlocks.has(id)) continue;
        questionBlocks.add(id);
        links.push({
          itemType: 'question',
          questionId: id,
          flashcardId: null,
          blockId: typeof block.id === 'string' ? block.id : null,
        });
      } else if (block.type === 'flashcard') {
        let id =
          typeof block.flashcardId === 'string'
            ? block.flashcardId
            : typeof block.itemKey === 'string'
              ? flashcardIds.get(block.itemKey)
              : undefined;
        if (id && typeof block.flashcardId === 'string') {
          if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
            throw new ConflictException('A linked flashcard reference is invalid.');
          }
          const [linked] = await tx
            .select({
              id: flashcards.id,
              retiredAt: flashcards.retiredAt,
              programId: subjects.programId,
            })
            .from(flashcards)
            .innerJoin(subjects, eq(flashcards.subjectId, subjects.id))
            .where(eq(flashcards.id, id))
            .limit(1);
          if (!linked || linked.retiredAt) {
            throw new ConflictException('A linked flashcard is unavailable.');
          }
          assertAssessmentItemProgramScope(
            'flashcard',
            targetSubject.programId,
            linked.programId,
          );
          id = linked.id;
        }
        if (!id || flashcardBlocks.has(id)) continue;
        flashcardBlocks.add(id);
        links.push({
          itemType: 'flashcard',
          questionId: null,
          flashcardId: id,
          blockId: typeof block.id === 'string' ? block.id : null,
        });
      }
    }
    if (questionBlocks.size === 0 && flashcardBlocks.size === 0) {
      for (const id of questionIds.values()) {
        links.push({
          itemType: 'question',
          questionId: id,
          flashcardId: null,
          blockId: null,
        });
      }
      for (const id of flashcardIds.values()) {
        links.push({
          itemType: 'flashcard',
          questionId: null,
          flashcardId: id,
          blockId: null,
        });
      }
    }
    await tx
      .delete(lessonAssessmentItems)
      .where(eq(lessonAssessmentItems.lessonId, lessonId));
    if (links.length > 0) {
      await tx.insert(lessonAssessmentItems).values(
        links.map((link) => ({ lessonId, ...link })),
      );
    }
    const activeFlashcardIds = links
      .filter((link) => link.itemType === 'flashcard' && link.flashcardId)
      .map((link) => link.flashcardId as string);
    await tx
      .update(flashcards)
      .set({ retiredAt: new Date() })
      .where(
        activeFlashcardIds.length > 0
          ? and(
              eq(flashcards.sourceLessonId, lessonId),
              isNull(flashcards.retiredAt),
              notInArray(flashcards.id, activeFlashcardIds),
            )
          : and(
              eq(flashcards.sourceLessonId, lessonId),
              isNull(flashcards.retiredAt),
            ),
      );
  }

  private async requireSubject(subjectId: string): Promise<void> {
    const [subject] = await this.requireDb()
      .select({ id: subjects.id })
      .from(subjects)
      .where(eq(subjects.id, subjectId))
      .limit(1);
    if (!subject) throw new NotFoundException('Topic not found');
  }

  private async lessonLockStatus(
    lessonId: string,
    userId: string,
  ): Promise<LessonEditorLockDto> {
    const [row] = await this.requireDb()
      .select({
        holderUserId: lessonEditorLocks.holderUserId,
        expiresAt: lessonEditorLocks.expiresAt,
        nickname: users.nickname,
        fullName: users.fullName,
      })
      .from(lessonEditorLocks)
      .innerJoin(users, eq(lessonEditorLocks.holderUserId, users.id))
      .where(
        and(
          eq(lessonEditorLocks.lessonId, lessonId),
          gt(lessonEditorLocks.expiresAt, new Date()),
        ),
      )
      .limit(1);
    return {
      acquired: row?.holderUserId === userId,
      lockOwner: row ? row.nickname || row.fullName : null,
      lockExpiresAt: row?.expiresAt.toISOString() ?? null,
    };
  }

  private async requireOwnedLessonLock(
    lessonId: string,
    userId: string,
    tx: Database | DatabaseTransaction = this.requireDb(),
  ): Promise<void> {
    const [lock] = await tx
      .select({ lessonId: lessonEditorLocks.lessonId })
      .from(lessonEditorLocks)
      .where(
        and(
          eq(lessonEditorLocks.lessonId, lessonId),
          eq(lessonEditorLocks.holderUserId, userId),
          gt(lessonEditorLocks.expiresAt, new Date()),
        ),
      )
      .limit(1);
    if (!lock) {
      throw new ConflictException(
        'You no longer hold the lesson edit lock. Reload before continuing.',
      );
    }
  }

  private async assertManagedMedia(
    lessonId: string,
    document: Record<string, unknown>,
    verifyUploaded: boolean,
  ): Promise<string[]> {
    const blocks = Array.isArray(document.blocks) ? document.blocks : [];
    const references = new Map<string, 'image' | 'video' | 'caption'>();
    function register(id: unknown, type: 'image' | 'video' | 'caption') {
      if (
        typeof id !== 'string' ||
        !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id) ||
        (references.has(id) && references.get(id) !== type)
      ) {
        throw new ConflictException('Invalid lesson media reference.');
      }
      references.set(id, type);
    }
    if (Array.isArray(document.questionGroups)) {
      for (const group of document.questionGroups) {
        if (group?.image?.assetId) register(group.image.assetId, 'image');
      }
    }
    for (const [index, raw] of blocks.entries()) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
      const block = raw as Record<string, unknown>;
      if (
        block.type === 'image' &&
        (typeof block.assetId !== 'string' ||
          !block.assetId.trim() ||
          typeof block.url === 'string')
      ) {
        throw new ConflictException(
          `Image block ${index + 1} must use a managed uploaded asset.`,
        );
      }
      if (
        (block.type === 'image' || block.type === 'question') &&
        block.assetId
      ) {
        register(block.assetId, 'image');
      }
      if (block.type === 'video') {
        if (block.assetId) register(block.assetId, 'video');
        else if (!block.url)
          throw new ConflictException(
            'Upload a video or enter a supported video URL.',
          );
      }
      if (
        block.type === 'video' &&
        typeof block.captionsAssetId === 'string' &&
        block.captionsAssetId.trim()
      ) {
        register(block.captionsAssetId, 'caption');
      }
    }

    if (references.size === 0) return [];
    const assets = await this.requireDb()
      .select()
      .from(lessonAssets)
      .where(
        and(
          eq(lessonAssets.lessonId, lessonId),
          inArray(lessonAssets.id, [...references.keys()]),
        ),
      );
    if (assets.length !== references.size) {
      throw new ConflictException(
        'A media block references an asset that does not belong to this lesson.',
      );
    }
    for (const asset of assets) {
      const expectedType = references.get(asset.id);
      if (expectedType !== asset.type) {
        throw new ConflictException(
          'A media block references an asset of the wrong type.',
        );
      }
      if (!verifyUploaded) continue;
      const metadata = await this.storage.getObjectMetadata(asset.objectKey);
      if (
        metadata.contentLength !== asset.contentLength ||
        metadata.contentType !== asset.contentType
      ) {
        throw new BadRequestException(
          `Uploaded asset "${asset.title}" does not match its declared file type or size.`,
        );
      }
      const prefix = await this.storage.getObjectPrefix(asset.objectKey);
      const isValid =
        expectedType === 'image'
          ? matchesImageSignature(asset.contentType, prefix)
          : expectedType === 'video'
            ? new TextDecoder().decode(prefix.subarray(4, 8)) === 'ftyp'
            : new TextDecoder()
                .decode(prefix)
                .replace(/^\uFEFF/, '')
                .startsWith('WEBVTT');
      if (!isValid) {
        throw new BadRequestException(
          `Uploaded asset "${asset.title}" has invalid file content.`,
        );
      }
    }
    return [...references.keys()];
  }

  private async storeDocument(
    objectKey: string,
    document: Record<string, unknown>,
  ): Promise<void> {
    try {
      await this.storage.putTextObject(objectKey, JSON.stringify(document));
    } catch {
      throw new ServiceUnavailableException(
        'Unable to store the lesson document in object storage',
      );
    }
  }

  private async readDocument(
    objectKey: string,
  ): Promise<Record<string, unknown>> {
    try {
      const raw = await this.storage.getTextObject(objectKey);
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Stored document is not an object');
      }
      return parsed as Record<string, unknown>;
    } catch {
      throw new ServiceUnavailableException(
        'The stored lesson document is unreadable',
      );
    }
  }

  private async cleanupStoredObject(objectKey: string | null): Promise<void> {
    if (!objectKey) return;
    try {
      await this.storage.deleteObject(objectKey);
    } catch (error) {
      this.logger.error(
        'Unable to remove a stale lesson object from storage.',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
