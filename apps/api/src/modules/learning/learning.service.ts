import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { and, count, desc, eq, gte, inArray } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../db/db.module.js';
import type { Database } from '../../db/index.js';
import {
  flashcardReviews,
  flashcards,
  lessonCompletions,
  lessonAnnotations,
  lessons,
  subjects,
  studyCheckins,
  userActivatedFlashcards,
} from '../../db/schema.js';
import { ContentService } from '../content/content.service.js';
import { gradeAnswer } from '../content/grading.js';
import { CoursesService } from '../courses/courses.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import type {
  CreateLessonAnnotationDto,
  FlashcardReviewResultDto,
  LessonAnnotationDto,
  LearningOverviewDto,
  LessonFlashcardDto,
  PracticeResultDto,
  StreakDto,
} from './learning.dto.js';

const REVIEW_OFFSETS_MS: Record<'again' | 'hard' | 'good' | 'easy', number> = {
  again: 10 * 60 * 1000,
  hard: 24 * 60 * 60 * 1000,
  good: 3 * 24 * 60 * 60 * 1000,
  easy: 7 * 24 * 60 * 60 * 1000,
};

export type ProgramSeasonActivity = {
  lessonTotal: number;
  flashcardTotal: number;
  users: Array<{
    userId: string;
    lessonsCompleted: number;
    flashcardsReviewed: number;
  }>;
};

export function toManilaDateStr(date = new Date()): string {
  const manilaMs = date.getTime() + 8 * 60 * 60 * 1000;
  return new Date(manilaMs).toISOString().slice(0, 10);
}

export function computeStreak(
  datesDesc: string[],
  todayStr: string,
  yesterdayStr: string,
): StreakDto {
  const unique = new Set(datesDesc);
  const checkedInToday = unique.has(todayStr);
  let cursor: string = checkedInToday
    ? todayStr
    : unique.has(yesterdayStr)
      ? yesterdayStr
      : '';
  if (!cursor) return { streakCount: 0, checkedInToday: false };

  let streakCount = 0;
  while (unique.has(cursor)) {
    streakCount += 1;
    const prev = new Date(`${cursor}T00:00:00Z`);
    prev.setUTCDate(prev.getUTCDate() - 1);
    cursor = prev.toISOString().slice(0, 10);
  }
  return { streakCount, checkedInToday };
}

@Injectable()
export class LearningService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database | null,
    private readonly contentService: ContentService,
    private readonly coursesService: CoursesService,
    private readonly paymentsService: PaymentsService,
  ) {}

  private requireDb(): Database {
    if (!this.db) {
      throw new ServiceUnavailableException('Database is not configured');
    }
    return this.db;
  }

  async getProgramOverview(
    userId: string,
    programId: string,
  ): Promise<LearningOverviewDto> {
    const db = this.requireDb();
    const [
      entitled,
      topics,
      lessons,
      questions,
      cards,
      completions,
      reviews,
      activations,
    ] = await Promise.all([
      this.paymentsService.hasActiveEntitlement(userId, programId),
      this.coursesService.listProgramTopicTree(programId),
      this.contentService.listProgramLessons(programId),
      this.contentService.listProgramQuestions(programId),
      this.contentService.listProgramFlashcards(programId),
      db
        .select({ lessonId: lessonCompletions.lessonId })
        .from(lessonCompletions)
        .where(eq(lessonCompletions.userId, userId)),
      db
        .select({
          flashcardId: flashcardReviews.flashcardId,
          rating: flashcardReviews.rating,
        })
        .from(flashcardReviews)
        .where(eq(flashcardReviews.userId, userId)),
      db
        .select({ flashcardId: userActivatedFlashcards.flashcardId })
        .from(userActivatedFlashcards)
        .where(eq(userActivatedFlashcards.userId, userId)),
    ]);

    const completedSet = new Set(completions.map((c) => c.lessonId));
    const reviewMap = new Map(reviews.map((r) => [r.flashcardId, r.rating]));
    const activatedSet = new Set(activations.map((a) => a.flashcardId));

    const lessonItems = lessons.map((l) => {
      const unlocked = l.isFreePreview || entitled;
      return {
        id: l.id,
        subjectId: l.subjectId,
        subjectCode: l.subjectCode,
        title: l.title,
        summary: l.summary,
        bodyMarkdown: unlocked ? l.bodyMarkdown : null,
        isFreePreview: l.isFreePreview,
        locked: !unlocked,
        completed: completedSet.has(l.id),
      };
    });
    const materialsByLesson = await this.contentService.listLessonMaterials(
      lessonItems.filter((lesson) => !lesson.locked).map((lesson) => lesson.id),
    );

    return {
      topics,
      lessons: lessonItems.map((lesson) => ({
        ...lesson,
        materials: materialsByLesson.get(lesson.id) ?? [],
      })),
      practiceQuestions: questions
        .filter((q) => q.isFreePreview || entitled)
        .map((q) => ({
          id: q.id,
          subjectId: q.subjectId,
          subjectCode: q.subjectCode,
          sourceLessonId: q.sourceLessonId,
          lessonTitle: q.lessonTitle,
          type: q.type,
          prompt: q.prompt,
          diagramSvg: q.diagramSvg,
          tags: q.tags,
          choices: q.choices,
        })),
      flashcards: cards
        .filter(
          (c) =>
            (c.isFreePreview || entitled) &&
            (c.sourceLessonId === null || activatedSet.has(c.id)),
        )
        .map((c) => ({
          id: c.id,
          subjectCode: c.subjectCode,
          front: c.front,
          back: c.back,
          lastRating: reviewMap.get(c.id) ?? null,
        })),
    };
  }

  async getProgramSeasonActivity(
    programId: string,
    userIds: string[],
    startedAt: Date,
  ): Promise<ProgramSeasonActivity> {
    const [programLessons, programFlashcards] = await Promise.all([
      this.contentService.listProgramLessons(programId),
      this.contentService.listProgramFlashcards(programId),
    ]);

    if (userIds.length === 0) {
      return {
        lessonTotal: programLessons.length,
        flashcardTotal: programFlashcards.length,
        users: [],
      };
    }

    const db = this.requireDb();
    const [lessonCounts, flashcardCounts] = await Promise.all([
      db
        .select({
          userId: lessonCompletions.userId,
          count: count(),
        })
        .from(lessonCompletions)
        .innerJoin(lessons, eq(lessonCompletions.lessonId, lessons.id))
        .innerJoin(subjects, eq(lessons.subjectId, subjects.id))
        .where(
          and(
            eq(subjects.programId, programId),
            inArray(lessonCompletions.userId, userIds),
            gte(lessonCompletions.completedAt, startedAt),
          ),
        )
        .groupBy(lessonCompletions.userId),
      db
        .select({
          userId: flashcardReviews.userId,
          count: count(),
        })
        .from(flashcardReviews)
        .innerJoin(flashcards, eq(flashcardReviews.flashcardId, flashcards.id))
        .innerJoin(subjects, eq(flashcards.subjectId, subjects.id))
        .where(
          and(
            eq(subjects.programId, programId),
            inArray(flashcardReviews.userId, userIds),
            gte(flashcardReviews.reviewedAt, startedAt),
          ),
        )
        .groupBy(flashcardReviews.userId),
    ]);

    const completedByUser = new Map(
      lessonCounts.map((row) => [row.userId, row.count]),
    );
    const reviewedByUser = new Map(
      flashcardCounts.map((row) => [row.userId, row.count]),
    );

    return {
      lessonTotal: programLessons.length,
      flashcardTotal: programFlashcards.length,
      users: userIds.map((userId) => ({
        userId,
        lessonsCompleted: completedByUser.get(userId) ?? 0,
        flashcardsReviewed: reviewedByUser.get(userId) ?? 0,
      })),
    };
  }

  async createAnnotation(
    userId: string,
    lessonId: string,
    dto: CreateLessonAnnotationDto,
  ): Promise<LessonAnnotationDto> {
    const lesson = await this.contentService.findAccessibleLesson?.(
      lessonId,
      userId,
    );
    if (!lesson) {
      throw new NotFoundException('Lesson not found');
    }
    if (
      lesson.unlocked === false ||
      (!lesson.isFreePreview &&
        lesson.unlocked !== true &&
        lesson.programId &&
        !(await this.paymentsService.hasActiveEntitlement(
          userId,
          lesson.programId,
        )))
    ) {
      throw new ForbiddenException('Active subscription required');
    }
    const [created] = await this.requireDb()
      .insert(lessonAnnotations)
      .values({
        userId,
        lessonId,
        kind: dto.kind,
        blockId: dto.blockId ?? null,
        startOffset: dto.startOffset ?? null,
        endOffset: dto.endOffset ?? null,
        selectedText: dto.selectedText?.trim() || null,
        markdown: dto.markdown ?? null,
        color: dto.color ?? null,
      })
      .returning();
    return {
      id: created.id,
      lessonId: created.lessonId,
      kind: created.kind,
      blockId: created.blockId,
      startOffset: created.startOffset,
      endOffset: created.endOffset,
      selectedText: created.selectedText,
      markdown: created.markdown,
      color: created.color,
      unavailable: created.unavailable,
    };
  }

  async listAnnotations(
    userId: string,
    lessonId: string,
  ): Promise<LessonAnnotationDto[]> {
    const rows = await this.requireDb()
      .select()
      .from(lessonAnnotations)
      .where(
        and(
          eq(lessonAnnotations.userId, userId),
          eq(lessonAnnotations.lessonId, lessonId),
        ),
      );
    return rows.map((row) => ({
      id: row.id,
      lessonId: row.lessonId,
      kind: row.kind,
      blockId: row.blockId,
      startOffset: row.startOffset,
      endOffset: row.endOffset,
      selectedText: row.selectedText,
      markdown: row.markdown,
      color: row.color,
      unavailable: row.unavailable,
    }));
  }

  async deleteAnnotation(userId: string, annotationId: string): Promise<void> {
    await this.requireDb()
      .delete(lessonAnnotations)
      .where(
        and(
          eq(lessonAnnotations.id, annotationId),
          eq(lessonAnnotations.userId, userId),
        ),
      );
  }

  async getLessonDocument(
    userId: string,
    lessonId: string,
  ): Promise<Record<string, unknown>> {
    const lesson = await this.contentService.findAccessibleLesson(
      lessonId,
      userId,
    );
    if (!lesson) throw new NotFoundException('Lesson not found');
    if (
      !lesson.isFreePreview &&
      !(await this.paymentsService.hasActiveEntitlement(
        userId,
        lesson.programId,
      ))
    ) {
      throw new ForbiddenException('Active subscription required');
    }
    return this.contentService.getEmbeddedLessonDocument(lessonId);
  }

  async searchProgramDocuments(
    userId: string,
    programId: string,
    query: string,
  ): Promise<Array<{ lessonId: string; title: string; subjectCode: string; blockId: string; excerpt: string }>> {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const entitled = await this.paymentsService.hasActiveEntitlement(
      userId,
      programId,
    );
    const lessons = await this.contentService.listProgramLessons(programId);
    const results: Array<{ lessonId: string; title: string; subjectCode: string; blockId: string; excerpt: string }> = [];
    for (const lesson of lessons) {
      if (!lesson.isFreePreview && !entitled) continue;
      const document = await this.contentService.getEmbeddedLessonDocument(
        lesson.id,
      );
      const blocks = Array.isArray(document.blocks) ? document.blocks : [];
      for (const block of blocks) {
        if (!block || typeof block !== 'object') continue;
        const record = block as Record<string, unknown>;
        const text = Object.values(record)
          .filter((value) => typeof value === 'string')
          .join(' ');
        if (!text.toLowerCase().includes(trimmed.toLowerCase())) continue;
        const index = text.toLowerCase().indexOf(trimmed.toLowerCase());
        results.push({
          lessonId: lesson.id,
          title: lesson.title,
          subjectCode: lesson.subjectCode,
          blockId: typeof record.id === 'string' ? record.id : '',
          excerpt: text.slice(Math.max(0, index - 50), index + trimmed.length + 80),
        });
      }
    }
    return results;
  }

  async completeLesson(userId: string, lessonId: string): Promise<void> {
    await this.requireDb()
      .insert(lessonCompletions)
      .values({ userId, lessonId })
      .onConflictDoNothing();
  }

  async checkPracticeAnswer(
    userId: string,
    questionId: string,
    answer: string,
  ): Promise<PracticeResultDto> {
    const q = await this.contentService.findQuestionAnswerKey(questionId);
    if (!q) {
      throw new NotFoundException('Question not found');
    }
    if (!q.isFreePreview) {
      const entitled = await this.paymentsService.hasActiveEntitlement(
        userId,
        q.programId,
      );
      if (!entitled) {
        throw new ForbiddenException('Active subscription required');
      }
    }
    return {
      correct: gradeAnswer(q.type, q.answerKey, answer),
      correctAnswer: q.answerKey,
      explanation: q.explanation,
    };
  }

  async reviewFlashcard(
    userId: string,
    flashcardId: string,
    rating: 'again' | 'hard' | 'good' | 'easy',
  ): Promise<FlashcardReviewResultDto> {
    const now = new Date();
    const nextReviewAt = new Date(now.getTime() + REVIEW_OFFSETS_MS[rating]);

    await this.requireDb()
      .insert(flashcardReviews)
      .values({
        userId,
        flashcardId,
        rating,
        nextReviewAt,
        reviewedAt: now,
      })
      .onConflictDoUpdate({
        target: [flashcardReviews.userId, flashcardReviews.flashcardId],
        set: { rating, nextReviewAt, reviewedAt: now },
      });

    return {
      flashcardId,
      rating,
      nextReviewAt: nextReviewAt.toISOString(),
    };
  }

  async getStreak(userId: string): Promise<StreakDto> {
    const rows = await this.requireDb()
      .select({ checkinDate: studyCheckins.checkinDate })
      .from(studyCheckins)
      .where(eq(studyCheckins.userId, userId))
      .orderBy(desc(studyCheckins.checkinDate))
      .limit(90);

    const now = new Date();
    const todayStr = toManilaDateStr(now);
    const yesterdayStr = toManilaDateStr(
      new Date(now.getTime() - 24 * 60 * 60 * 1000),
    );
    return computeStreak(
      rows.map((r) => r.checkinDate),
      todayStr,
      yesterdayStr,
    );
  }

  async getLessonFlashcards(
    userId: string,
    lessonId: string,
  ): Promise<LessonFlashcardDto[]> {
    const lesson = await this.contentService.findAccessibleLesson(lessonId);
    if (!lesson) throw new NotFoundException('Lesson not found');
    const entitled =
      lesson.isFreePreview ||
      (await this.paymentsService.hasActiveEntitlement(
        userId,
        lesson.programId,
      ));
    if (!entitled) {
      throw new ForbiddenException(
        'Subscription required to access this lesson',
      );
    }

    const lessonCards = await this.contentService.listLessonFlashcards(lessonId);
    if (lessonCards.length === 0) return [];

    const db = this.requireDb();
    const cardIds = lessonCards.map((c) => c.id);
    const activations = await db
      .select({ flashcardId: userActivatedFlashcards.flashcardId })
      .from(userActivatedFlashcards)
      .where(
        and(
          eq(userActivatedFlashcards.userId, userId),
          inArray(userActivatedFlashcards.flashcardId, cardIds),
        ),
      );
    const activatedSet = new Set(activations.map((a) => a.flashcardId));

    return lessonCards.map((card) => ({
      id: card.id,
      subjectCode: card.subjectCode,
      front: card.front,
      back: card.back,
      isFreePreview: card.isFreePreview,
      activated: activatedSet.has(card.id),
      sourceItemId: card.sourceItemId,
    }));
  }

  async activateLessonFlashcards(
    userId: string,
    lessonId: string,
    flashcardIds: string[],
  ): Promise<LessonFlashcardDto[]> {
    const lesson = await this.contentService.findAccessibleLesson(lessonId);
    if (!lesson) throw new NotFoundException('Lesson not found');
    const entitled =
      lesson.isFreePreview ||
      (await this.paymentsService.hasActiveEntitlement(
        userId,
        lesson.programId,
      ));
    if (!entitled) {
      throw new ForbiddenException(
        'Subscription required to activate flashcards for this lesson',
      );
    }

    const lessonCards = await this.contentService.listLessonFlashcards(lessonId);
    const lessonCardIds = lessonCards.map((c) => c.id);
    const validSet = new Set(lessonCardIds);
    const selectedIds = [...new Set(flashcardIds)].filter((id) =>
      validSet.has(id),
    );

    const db = this.requireDb();
    await db.transaction(async (tx) => {
      if (lessonCardIds.length > 0) {
        await tx
          .delete(userActivatedFlashcards)
          .where(
            and(
              eq(userActivatedFlashcards.userId, userId),
              inArray(userActivatedFlashcards.flashcardId, lessonCardIds),
            ),
          );
      }
      if (selectedIds.length > 0) {
        await tx
          .insert(userActivatedFlashcards)
          .values(
            selectedIds.map((flashcardId) => ({
              userId,
              flashcardId,
            })),
          )
          .onConflictDoNothing();
      }
    });

    return this.getLessonFlashcards(userId, lessonId);
  }

  async checkInToday(userId: string): Promise<StreakDto> {
    const checkinDate = toManilaDateStr();
    await this.requireDb()
      .insert(studyCheckins)
      .values({ userId, checkinDate })
      .onConflictDoNothing();
    return this.getStreak(userId);
  }

  async getAdminLearningStats(since7dDateStr: string): Promise<{
    activeRevieweesLast7Days: number;
    lessonCompletionsByProgram: Record<string, number>;
    flashcardReviewsByProgram: Record<string, number>;
    lessonCompletionsByMonth: Record<string, number>;
  }> {
    const db = this.requireDb();
    const [checkinRows, completionRows, reviewRows] = await Promise.all([
      db
        .select({ userId: studyCheckins.userId })
        .from(studyCheckins)
        .where(gte(studyCheckins.checkinDate, since7dDateStr)),
      db
        .select({
          programId: subjects.programId,
          completedAt: lessonCompletions.completedAt,
        })
        .from(lessonCompletions)
        .innerJoin(lessons, eq(lessonCompletions.lessonId, lessons.id))
        .innerJoin(subjects, eq(lessons.subjectId, subjects.id)),
      db
        .select({
          programId: subjects.programId,
        })
        .from(flashcardReviews)
        .innerJoin(flashcards, eq(flashcardReviews.flashcardId, flashcards.id))
        .innerJoin(subjects, eq(flashcards.subjectId, subjects.id)),
    ]);

    const activeUserIds = new Set(checkinRows.map((row) => row.userId));
    const lessonCompletionsByProgram: Record<string, number> = {};
    const lessonCompletionsByMonth: Record<string, number> = {};

    for (const row of completionRows) {
      lessonCompletionsByProgram[row.programId] =
        (lessonCompletionsByProgram[row.programId] ?? 0) + 1;
      const monthKey = row.completedAt
        .toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
        .slice(0, 7);
      lessonCompletionsByMonth[monthKey] =
        (lessonCompletionsByMonth[monthKey] ?? 0) + 1;
    }

    const flashcardReviewsByProgram: Record<string, number> = {};
    for (const row of reviewRows) {
      flashcardReviewsByProgram[row.programId] =
        (flashcardReviewsByProgram[row.programId] ?? 0) + 1;
    }

    return {
      activeRevieweesLast7Days: activeUserIds.size,
      lessonCompletionsByProgram,
      flashcardReviewsByProgram,
      lessonCompletionsByMonth,
    };
  }
}
