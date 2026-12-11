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
  lessons,
  subjects,
  studyCheckins,
} from '../../db/schema.js';
import { ContentService } from '../content/content.service.js';
import { gradeAnswer } from '../content/grading.js';
import { PaymentsService } from '../payments/payments.service.js';
import type {
  FlashcardReviewResultDto,
  LearningOverviewDto,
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
    const [entitled, lessons, questions, cards, completions, reviews] =
      await Promise.all([
        this.paymentsService.hasActiveEntitlement(userId, programId),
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
      ]);

    const completedSet = new Set(completions.map((c) => c.lessonId));
    const reviewMap = new Map(reviews.map((r) => [r.flashcardId, r.rating]));

    const lessonItems = lessons.map((l) => {
      const unlocked = l.isFreePreview || entitled;
      return {
        id: l.id,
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
      lessons: lessonItems.map((lesson) => ({
        ...lesson,
        materials: materialsByLesson.get(lesson.id) ?? [],
      })),
      practiceQuestions: questions
        .filter((q) => q.isFreePreview || entitled)
        .map((q) => ({
          id: q.id,
          subjectCode: q.subjectCode,
          type: q.type,
          prompt: q.prompt,
          choices: q.choices,
        })),
      flashcards: cards
        .filter((c) => c.isFreePreview || entitled)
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

  async checkInToday(userId: string): Promise<StreakDto> {
    const checkinDate = toManilaDateStr();
    await this.requireDb()
      .insert(studyCheckins)
      .values({ userId, checkinDate })
      .onConflictDoNothing();
    return this.getStreak(userId);
  }
}
