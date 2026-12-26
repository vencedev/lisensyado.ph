import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { and, count, desc, eq, gte, inArray, ne } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../db/db.module.js';
import type { Database } from '../../db/index.js';
import {
  flashcardReviews,
  flashcards,
  learningTrailEvents,
  lessonCompletions,
  lessonPracticeProgress,
  lessonAnnotations,
  lessons,
  questionOfDayAttempts,
  questions,
  subjects,
  studyCheckins,
  userActivatedFlashcards,
} from '../../db/schema.js';
import { ContentService } from '../content/content.service.js';
import { gradeAnswer } from '../content/grading.js';
import { CoursesService } from '../courses/courses.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { LESSON_MASTERY_PROBLEM_LIMIT } from './learning.dto.js';
import type {
  CreateLessonAnnotationDto,
  FlashcardReviewResultDto,
  LessonPracticeAnswerDto,
  LessonAnnotationDto,
  LessonDocumentSearchResultDto,
  LearningNotificationsDto,
  LearningOverviewDto,
  LearningTrailEntryDto,
  LessonPracticeSetDto,
  LessonPracticeSubmitResultDto,
  SubmitLessonPracticeDto,
  LessonFlashcardDto,
  PracticeResultDto,
  QuestionSolutionDto,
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
    lessonsPerfected: number;
    lessonsCompletedOnly: number;
    flashcardsReviewed: number;
    checkinDays?: number;
    questionOfDayCount?: number;
  }>;
};

export function groupLessonCredits(
  users: string[],
  perfected: { userId: string; id: string }[],
  completed: { userId: string; id: string }[],
) {
  const credits = new Map(users.map(id => [id, {
    mastered: new Set<string>(),
    completedOnly: new Set<string>(),
    completed: 0,
  }]));
  for (const row of perfected) credits.get(row.userId)?.mastered.add(row.id);
  for (const row of completed) {
    const user = credits.get(row.userId);
    if (!user) continue;
    user.completed++;
    if (!user.mastered.has(row.id)) user.completedOnly.add(row.id);
  }
  return credits;
}

export function toManilaDateStr(date = new Date()): string {
  const manilaMs = date.getTime() + 8 * 60 * 60 * 1000;
  return new Date(manilaMs).toISOString().slice(0, 10);
}

function getUtcDayOfYear(date: Date): number {
  return Math.floor(
    (Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) -
      Date.UTC(date.getUTCFullYear(), 0, 0)) /
      86_400_000,
  );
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

type LessonPracticeQuestionSelection = {
  id: string;
  sourceLessonId: string | null;
  groupKey: string | null;
};

export function selectLessonPracticeQuestions<
  T extends LessonPracticeQuestionSelection,
>(availableQuestions: T[], answers: LessonPracticeAnswerDto[]): T[] {
  if (answers.length === 0) {
    throw new BadRequestException('Select at least one practice question');
  }

  const answerMap = new Map<string, string>();
  for (const answer of answers) {
    if (
      !answer ||
      typeof answer.questionId !== 'string' ||
      typeof answer.answer !== 'string' ||
      !answer.answer.trim()
    ) {
      throw new BadRequestException('Answer every selected practice question');
    }
    if (answerMap.has(answer.questionId)) {
      throw new BadRequestException('Duplicate practice question answers');
    }
    answerMap.set(answer.questionId, answer.answer);
  }

  const availableById = new Map(
    availableQuestions.map((question) => [question.id, question]),
  );
  for (const questionId of answerMap.keys()) {
    if (!availableById.has(questionId)) {
      throw new BadRequestException(
        'A selected question is not available for this lesson',
      );
    }
  }

  const selectedQuestions = availableQuestions.filter((question) =>
    answerMap.has(question.id),
  );
  const problemKey = (question: LessonPracticeQuestionSelection) =>
    question.groupKey
      ? `group:${question.sourceLessonId ?? 'unlinked'}::${question.groupKey}`
      : `question:${question.id}`;
  const selectedProblemKeys = new Set(selectedQuestions.map(problemKey));

  if (selectedProblemKeys.size > LESSON_MASTERY_PROBLEM_LIMIT) {
    throw new BadRequestException(
      `A mastery check can include at most ${LESSON_MASTERY_PROBLEM_LIMIT} problems`,
    );
  }

  for (const question of selectedQuestions) {
    if (!question.groupKey) continue;
    const key = problemKey(question);
    const groupQuestions = availableQuestions.filter(
      (candidate) => problemKey(candidate) === key,
    );
    if (groupQuestions.some((candidate) => !answerMap.has(candidate.id))) {
      throw new BadRequestException(
        'All questions in a grouped problem must be submitted together',
      );
    }
  }

  const required = Math.min(LESSON_MASTERY_PROBLEM_LIMIT, new Set(availableQuestions.map(problemKey)).size);
  if (selectedProblemKeys.size !== required) {
    throw new BadRequestException('Submit the full Lesson Mastery Check');
  }
  return selectedQuestions;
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
      practiceProgressRows,
      trailRows,
      unreadRows,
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
      db
        .select({
          lessonId: lessonPracticeProgress.lessonId,
          attemptsCount: lessonPracticeProgress.attemptsCount,
          bestPercentage: lessonPracticeProgress.bestPercentage,
          perfected: lessonPracticeProgress.perfected,
          totalQuestions: lessonPracticeProgress.totalQuestions,
        })
        .from(lessonPracticeProgress)
        .where(eq(lessonPracticeProgress.userId, userId)),
      db
        .select({
          id: learningTrailEvents.id,
          lessonId: learningTrailEvents.lessonId,
          subjectCode: learningTrailEvents.subjectCode,
          lessonTitle: learningTrailEvents.lessonTitle,
          eventType: learningTrailEvents.eventType,
          title: learningTrailEvents.title,
          message: learningTrailEvents.message,
          isRead: learningTrailEvents.isRead,
          createdAt: learningTrailEvents.createdAt,
        })
        .from(learningTrailEvents)
        .where(
          and(
            eq(learningTrailEvents.userId, userId),
            eq(learningTrailEvents.programId, programId),
          ),
        )
        .orderBy(desc(learningTrailEvents.createdAt))
        .limit(6),
      db
        .select({ total: count() })
        .from(learningTrailEvents)
        .where(
          and(
            eq(learningTrailEvents.userId, userId),
            eq(learningTrailEvents.isRead, false),
            ne(learningTrailEvents.eventType, 'lesson_opened'),
          ),
        ),
    ]);

    const completedSet = new Set(completions.map((c) => c.lessonId));
    const reviewMap = new Map(reviews.map((r) => [r.flashcardId, r.rating]));
    const activatedSet = new Set(activations.map((a) => a.flashcardId));
    const practiceMap = new Map(
      practiceProgressRows.map((p) => [p.lessonId, p]),
    );
    const questionCountByLesson = new Map<string, number>();
    const questionCountBySubject = new Map<string, number>();
    for (const q of questions) {
      if (q.sourceLessonId) {
        questionCountByLesson.set(
          q.sourceLessonId,
          (questionCountByLesson.get(q.sourceLessonId) ?? 0) + 1,
        );
      }
      questionCountBySubject.set(
        q.subjectId,
        (questionCountBySubject.get(q.subjectId) ?? 0) + 1,
      );
    }

    const lessonItems = lessons.map((l) => {
      const unlocked = l.isFreePreview || entitled;
      const practice = practiceMap.get(l.id);
      const directCount = questionCountByLesson.get(l.id) ?? 0;
      const subjectCount = questionCountBySubject.get(l.subjectId) ?? 0;
      return {
        id: l.id,
        subjectId: l.subjectId,
        subjectCode: l.subjectCode,
        title: l.title,
        summary: l.summary,
        bodyMarkdown: unlocked ? l.bodyMarkdown : null,
        isFreePreview: l.isFreePreview,
        estimatedMinutes: l.estimatedMinutes,
        locked: !unlocked,
        completed: completedSet.has(l.id),
        practiceAttemptsCount: practice?.attemptsCount ?? 0,
        practiceBestPercentage: practice?.bestPercentage ?? 0,
        practicePerfected: practice?.perfected ?? false,
        practiceQuestionCount: Math.min(6, Math.max(directCount, subjectCount)),
        practiceAnsweredQuestionCount: practice?.totalQuestions ?? 0,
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
          difficulty: q.difficulty,
          tags: q.tags,
          choices: q.choices,
          groupId: q.groupKey,
          groupOrder: q.groupOrder,
          group: q.group,
        })),
      flashcards: cards
        .filter(
          (c) =>
            (c.isFreePreview || entitled) &&
            (c.sourceLessonId === null || activatedSet.has(c.id)),
        )
        .map((c) => ({
          id: c.id,
          subjectId: c.subjectId,
          subjectCode: c.subjectCode,
          sourceLessonId: c.sourceLessonId,
          front: c.front,
          back: c.back,
          lastRating: reviewMap.get(c.id) ?? null,
        })),
      recentTrail: trailRows.map((row) => ({
        id: row.id,
        lessonId: row.lessonId ?? null,
        subjectCode: row.subjectCode ?? null,
        lessonTitle: row.lessonTitle ?? null,
        eventType: row.eventType as LearningTrailEntryDto['eventType'],
        title: row.title,
        message: row.message,
        isRead: row.isRead,
        createdAt:
          row.createdAt instanceof Date
            ? row.createdAt.toISOString()
            : String(row.createdAt),
      })),
      unreadNotificationsCount: Number(unreadRows[0]?.total ?? 0),
    };
  }

  async checkQuestionOfTheDay(
    userId: string,
    programId: string,
    questionId: string,
    answer: string,
  ) {
    if (!(await this.coursesService.isRegistered(userId, programId))) {
      throw new ForbiddenException('Program registration required');
    }

    const now = new Date();
    const [entitled, programQuestions] = await Promise.all([
      this.paymentsService.hasActiveEntitlement(userId, programId),
      this.contentService.listProgramQuestions(programId),
    ]);
    const availableQuestions = programQuestions.filter(
      (question) => question.isFreePreview || entitled,
    );
    const question =
      availableQuestions[getUtcDayOfYear(now) % availableQuestions.length];
    if (!question || question.id !== questionId) {
      throw new BadRequestException(
        "Question is not today's Question of the Day",
      );
    }

    const result = await this.checkPracticeAnswer(userId, questionId, answer);
    const [attempt] = await this.requireDb()
      .insert(questionOfDayAttempts)
      .values({
        userId,
        programId,
        questionId,
        answeredDate: now.toISOString().slice(0, 10),
        answeredAt: now,
        correct: result.correct,
      })
      .onConflictDoNothing()
      .returning({ id: questionOfDayAttempts.id });

    return {
      correct: result.correct,
      correctAnswer: result.correctAnswer,
      explanation: result.explanation,
      detailedSolution: result.detailedSolution,
      firstTry: Boolean(attempt),
      answeredAt: now,
    };
  }

  // Combine the two actions by lesson before scoring. Completion still drives readiness.
  private async lessonCredits(
    programId: string,
    userIds: string[],
    since: Date,
    options?: { subjectCode?: string; globalScope?: boolean },
  ) {
    const db = this.requireDb();
    const scope = [
      options?.globalScope ? undefined : eq(subjects.programId, programId),
      options?.subjectCode ? eq(subjects.code, options.subjectCode) : undefined,
    ];
    const [perfected, completed] = await Promise.all([
      db.selectDistinct({ userId: learningTrailEvents.userId, id: lessons.id })
        .from(learningTrailEvents)
        .innerJoin(lessons, eq(learningTrailEvents.lessonId, lessons.id))
        .innerJoin(subjects, eq(lessons.subjectId, subjects.id))
        .where(and(
          eq(learningTrailEvents.eventType, 'practice_perfected'),
          inArray(learningTrailEvents.userId, userIds),
          gte(learningTrailEvents.createdAt, since),
          options?.globalScope ? undefined : eq(learningTrailEvents.programId, programId),
          ...scope,
        )),
      db.select({ userId: lessonCompletions.userId, id: lessons.id })
        .from(lessonCompletions)
        .innerJoin(lessons, eq(lessonCompletions.lessonId, lessons.id))
        .innerJoin(subjects, eq(lessons.subjectId, subjects.id))
        .where(and(
          inArray(lessonCompletions.userId, userIds),
          gte(lessonCompletions.completedAt, since),
          ...scope,
        )),
    ]);
    return groupLessonCredits(userIds, perfected, completed);
  }

  async getPersonalSeasonActivity(
    programId: string,
    userId: string,
    since: Date,
  ) {
    const db = this.requireDb();
    const [credits, reviewed, checkins, questionOfDay] = await Promise.all([
      this.lessonCredits(programId, [userId], since),
      db
        .select({ id: flashcardReviews.flashcardId })
        .from(flashcardReviews)
        .innerJoin(flashcards, eq(flashcardReviews.flashcardId, flashcards.id))
        .innerJoin(subjects, eq(flashcards.subjectId, subjects.id))
        .where(
          and(
            eq(flashcardReviews.userId, userId),
            eq(subjects.programId, programId),
            gte(flashcardReviews.reviewedAt, since),
          ),
        ),
      db
        .select({ day: studyCheckins.checkinDate })
        .from(studyCheckins)
        .where(
          and(
            eq(studyCheckins.userId, userId),
            gte(studyCheckins.checkinDate, toManilaDateStr(since)),
          ),
        ),
      db
        .select({ id: questionOfDayAttempts.id })
        .from(questionOfDayAttempts)
        .where(
          and(
            eq(questionOfDayAttempts.userId, userId),
            eq(questionOfDayAttempts.programId, programId),
            eq(questionOfDayAttempts.correct, true),
            gte(questionOfDayAttempts.answeredAt, since),
          ),
        ),
    ]);
    const today = toManilaDateStr();
    return {
      lessonIds: [...(credits.get(userId)?.mastered ?? [])],
      completedOnlyIds: [...(credits.get(userId)?.completedOnly ?? [])],
      flashcardIds: reviewed.map((row) => row.id),
      checkinDays: checkins.length,
      checkedToday: checkins.some((row) => row.day === today),
      questionOfDayCount: questionOfDay.length,
    };
  }

  async getProgramSeasonActivity(
    programId: string,
    userIds: string[],
    startedAt: Date,
    options?: { subjectCode?: string; globalScope?: boolean },
  ): Promise<ProgramSeasonActivity> {
    const [programLessons, programFlashcards] = await Promise.all([
      this.contentService.listProgramLessons(programId),
      this.contentService.listProgramFlashcards(programId),
    ]);

    const filteredLessons = options?.subjectCode
      ? programLessons.filter((l) => l.subjectCode === options.subjectCode)
      : programLessons;
    const filteredCards = options?.subjectCode
      ? programFlashcards.filter((c) => c.subjectCode === options.subjectCode)
      : programFlashcards;

    if (userIds.length === 0) {
      return {
        lessonTotal: filteredLessons.length,
        flashcardTotal: filteredCards.length,
        users: [],
      };
    }

    const db = this.requireDb();
    const cardFilters = [
      inArray(flashcardReviews.userId, userIds),
      gte(flashcardReviews.reviewedAt, startedAt),
    ];
    if (!options?.globalScope) {
      cardFilters.push(eq(subjects.programId, programId));
    }
    if (options?.subjectCode) {
      cardFilters.push(eq(subjects.code, options.subjectCode));
    }

    const sinceDateStr = toManilaDateStr(startedAt);

    const [credits, flashcardCounts, checkinCounts, questionOfDayCounts] =
      await Promise.all([
        this.lessonCredits(programId, userIds, startedAt, options),
        db
          .select({
            userId: flashcardReviews.userId,
            count: count(),
          })
          .from(flashcardReviews)
          .innerJoin(
            flashcards,
            eq(flashcardReviews.flashcardId, flashcards.id),
          )
          .innerJoin(subjects, eq(flashcards.subjectId, subjects.id))
          .where(and(...cardFilters))
          .groupBy(flashcardReviews.userId),
        db
          .select({
            userId: studyCheckins.userId,
            count: count(),
          })
          .from(studyCheckins)
          .where(
            and(
              inArray(studyCheckins.userId, userIds),
              gte(studyCheckins.checkinDate, sinceDateStr),
            ),
          )
          .groupBy(studyCheckins.userId),
        db
          .select({
            userId: questionOfDayAttempts.userId,
            count: count(),
          })
          .from(questionOfDayAttempts)
          .innerJoin(
            questions,
            eq(questionOfDayAttempts.questionId, questions.id),
          )
          .innerJoin(subjects, eq(questions.subjectId, subjects.id))
          .where(
            and(
              inArray(questionOfDayAttempts.userId, userIds),
              eq(questionOfDayAttempts.programId, programId),
              eq(questionOfDayAttempts.correct, true),
              gte(questionOfDayAttempts.answeredAt, startedAt),
              options?.subjectCode
                ? eq(subjects.code, options.subjectCode)
                : undefined,
            ),
          )
          .groupBy(questionOfDayAttempts.userId),
      ]);

    const reviewedByUser = new Map(
      flashcardCounts.map((row) => [row.userId, row.count]),
    );
    const checkinsByUser = new Map(
      checkinCounts.map((row) => [row.userId, row.count]),
    );
    const questionOfDayByUser = new Map(
      questionOfDayCounts.map((row) => [row.userId, row.count]),
    );

    return {
      lessonTotal: filteredLessons.length,
      flashcardTotal: filteredCards.length,
      users: userIds.map((userId) => ({
        userId,
        lessonsPerfected: credits.get(userId)?.mastered.size ?? 0,
        lessonsCompletedOnly: credits.get(userId)?.completedOnly.size ?? 0,
        lessonsCompleted: credits.get(userId)?.completed ?? 0,
        flashcardsReviewed: reviewedByUser.get(userId) ?? 0,
        checkinDays: checkinsByUser.get(userId) ?? 0,
        questionOfDayCount: questionOfDayByUser.get(userId) ?? 0,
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

  async streamLessonAsset(
    userId: string,
    lessonId: string,
    assetId: string,
    range?: string,
  ) {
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
    return this.contentService.streamLessonAsset(lessonId, assetId, range);
  }

  async searchProgramDocuments(
    userId: string,
    programId: string,
    query: string,
  ): Promise<LessonDocumentSearchResultDto[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const entitled = await this.paymentsService.hasActiveEntitlement(
      userId,
      programId,
    );
    const lessons = await this.contentService.listProgramLessons(programId);
    const results: LessonDocumentSearchResultDto[] = [];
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
          excerpt: text.slice(
            Math.max(0, index - 50),
            index + trimmed.length + 80,
          ),
        });
      }
    }
    return results;
  }

  async recordLessonVisit(
    userId: string,
    lessonId: string,
  ): Promise<LearningTrailEntryDto> {
    const db = this.requireDb();
    const [lesson] = await db
      .select({
        id: lessons.id,
        title: lessons.title,
        subjectCode: subjects.code,
        programId: subjects.programId,
        isFreePreview: lessons.isFreePreview,
      })
      .from(lessons)
      .innerJoin(subjects, eq(lessons.subjectId, subjects.id))
      .where(eq(lessons.id, lessonId))
      .limit(1);
    if (!lesson) {
      throw new NotFoundException('Lesson not found');
    }

    const [latest] = await db
      .select({
        id: learningTrailEvents.id,
        lessonId: learningTrailEvents.lessonId,
        subjectCode: learningTrailEvents.subjectCode,
        lessonTitle: learningTrailEvents.lessonTitle,
        eventType: learningTrailEvents.eventType,
        title: learningTrailEvents.title,
        message: learningTrailEvents.message,
        isRead: learningTrailEvents.isRead,
        createdAt: learningTrailEvents.createdAt,
      })
      .from(learningTrailEvents)
      .where(
        and(
          eq(learningTrailEvents.userId, userId),
          eq(learningTrailEvents.lessonId, lessonId),
          eq(learningTrailEvents.eventType, 'lesson_opened'),
          gte(
            learningTrailEvents.createdAt,
            new Date(Date.now() - 10 * 60 * 1000),
          ),
        ),
      )
      .orderBy(desc(learningTrailEvents.createdAt))
      .limit(1);

    if (latest) {
      return {
        ...latest,
        lessonId: latest.lessonId ?? null,
        subjectCode: latest.subjectCode ?? null,
        lessonTitle: latest.lessonTitle ?? null,
        eventType: latest.eventType as LearningTrailEntryDto['eventType'],
        createdAt:
          latest.createdAt instanceof Date
            ? latest.createdAt.toISOString()
            : String(latest.createdAt),
      };
    }

    const [inserted] = await db
      .insert(learningTrailEvents)
      .values({
        userId,
        programId: lesson.programId,
        lessonId: lesson.id,
        subjectCode: lesson.subjectCode,
        lessonTitle: lesson.title,
        eventType: 'lesson_opened',
        title: 'Where I Left Off updated',
        message: `Opened ${lesson.subjectCode} · ${lesson.title}`,
        isRead: true,
      })
      .returning();

    return {
      id: inserted.id,
      lessonId: inserted.lessonId ?? null,
      subjectCode: inserted.subjectCode ?? null,
      lessonTitle: inserted.lessonTitle ?? null,
      eventType: inserted.eventType as LearningTrailEntryDto['eventType'],
      title: inserted.title,
      message: inserted.message,
      isRead: inserted.isRead,
      createdAt:
        inserted.createdAt instanceof Date
          ? inserted.createdAt.toISOString()
          : String(inserted.createdAt),
    };
  }

  async listNotifications(userId: string): Promise<LearningNotificationsDto> {
    const db = this.requireDb();
    const [items, unreadRows] = await Promise.all([
      db
        .select({
          id: learningTrailEvents.id,
          lessonId: learningTrailEvents.lessonId,
          subjectCode: learningTrailEvents.subjectCode,
          lessonTitle: learningTrailEvents.lessonTitle,
          eventType: learningTrailEvents.eventType,
          title: learningTrailEvents.title,
          message: learningTrailEvents.message,
          isRead: learningTrailEvents.isRead,
          createdAt: learningTrailEvents.createdAt,
        })
        .from(learningTrailEvents)
        .where(
          and(
            eq(learningTrailEvents.userId, userId),
            ne(learningTrailEvents.eventType, 'lesson_opened'),
          ),
        )
        .orderBy(desc(learningTrailEvents.createdAt))
        .limit(15),
      db
        .select({ total: count() })
        .from(learningTrailEvents)
        .where(
          and(
            eq(learningTrailEvents.userId, userId),
            eq(learningTrailEvents.isRead, false),
            ne(learningTrailEvents.eventType, 'lesson_opened'),
          ),
        ),
    ]);

    return {
      unreadCount: Number(unreadRows[0]?.total ?? 0),
      items: items.map((row) => ({
        id: row.id,
        lessonId: row.lessonId ?? null,
        subjectCode: row.subjectCode ?? null,
        lessonTitle: row.lessonTitle ?? null,
        eventType: row.eventType as LearningTrailEntryDto['eventType'],
        title: row.title,
        message: row.message,
        isRead: row.isRead,
        createdAt:
          row.createdAt instanceof Date
            ? row.createdAt.toISOString()
            : String(row.createdAt),
      })),
    };
  }

  async markAllNotificationsRead(userId: string): Promise<void> {
    await this.requireDb()
      .update(learningTrailEvents)
      .set({ isRead: true })
      .where(
        and(
          eq(learningTrailEvents.userId, userId),
          eq(learningTrailEvents.isRead, false),
        ),
      );
  }

  async completeLesson(userId: string, lessonId: string): Promise<void> {
    const db = this.requireDb();
    await db
      .insert(lessonCompletions)
      .values({ userId, lessonId })
      .onConflictDoNothing();

    const [lesson] = await db
      .select({
        id: lessons.id,
        title: lessons.title,
        subjectCode: subjects.code,
        programId: subjects.programId,
      })
      .from(lessons)
      .innerJoin(subjects, eq(lessons.subjectId, subjects.id))
      .where(eq(lessons.id, lessonId))
      .limit(1);

    if (lesson) {
      await db.insert(learningTrailEvents).values({
        userId,
        programId: lesson.programId,
        lessonId: lesson.id,
        subjectCode: lesson.subjectCode,
        lessonTitle: lesson.title,
        eventType: 'lesson_completed',
        title: 'Lesson completed',
        message: `Completed ${lesson.subjectCode} · ${lesson.title}`,
        isRead: false,
      });
    }
  }

  async getLessonPracticeSet(
    userId: string,
    lessonId: string,
  ): Promise<LessonPracticeSetDto> {
    const practiceSet =
      await this.contentService.findLessonPracticeSet(lessonId);
    if (!practiceSet) {
      throw new NotFoundException('Lesson not found');
    }
    if (!practiceSet.isFreePreview) {
      const entitled = await this.paymentsService.hasActiveEntitlement(
        userId,
        practiceSet.programId,
      );
      if (!entitled) {
        throw new ForbiddenException('Active subscription required');
      }
    }
    const [existing] = await this.requireDb()
      .select({
        attemptsCount: lessonPracticeProgress.attemptsCount,
        bestScore: lessonPracticeProgress.bestScore,
        totalQuestions: lessonPracticeProgress.totalQuestions,
        bestPercentage: lessonPracticeProgress.bestPercentage,
        perfected: lessonPracticeProgress.perfected,
      })
      .from(lessonPracticeProgress)
      .where(
        and(
          eq(lessonPracticeProgress.userId, userId),
          eq(lessonPracticeProgress.lessonId, lessonId),
        ),
      )
      .limit(1);

    return {
      lessonId: practiceSet.lessonId,
      lessonTitle: practiceSet.lessonTitle,
      subjectCode: practiceSet.subjectCode,
      maxProblemsPerAttempt: LESSON_MASTERY_PROBLEM_LIMIT,
      questions: practiceSet.questions.map((q) => ({
        id: q.id,
        sourceLessonId: q.sourceLessonId,
        sourceItemId: q.sourceItemId,
        type: q.type,
        difficulty: q.difficulty,
        tags: q.tags,
        prompt: q.prompt,
        diagramSvg: q.diagramSvg,
        choices: q.choices,
        groupId: q.groupKey,
        groupOrder: q.groupOrder,
        group: q.group,
      })),
      progress: existing ?? {
        attemptsCount: 0,
        bestScore: 0,
        totalQuestions: practiceSet.questions.length,
        bestPercentage: 0,
        perfected: false,
      },
    };
  }

  async submitLessonPractice(
    userId: string,
    lessonId: string,
    dto: SubmitLessonPracticeDto,
  ): Promise<LessonPracticeSubmitResultDto> {
    const practiceSet =
      await this.contentService.findLessonPracticeSet(lessonId);
    if (!practiceSet) {
      throw new NotFoundException('Lesson not found');
    }
    if (!practiceSet.isFreePreview) {
      const entitled = await this.paymentsService.hasActiveEntitlement(
        userId,
        practiceSet.programId,
      );
      if (!entitled) {
        throw new ForbiddenException('Active subscription required');
      }
    }

    const selectedQuestions = selectLessonPracticeQuestions(
      practiceSet.questions,
      dto.answers,
    );
    const answerMap = new Map(dto.answers.map((a) => [a.questionId, a.answer]));
    const results = selectedQuestions.map((q) => {
      const userAnswer = answerMap.get(q.id) ?? '';
      return {
        questionId: q.id,
        difficulty: q.difficulty,
        correct: userAnswer
          ? gradeAnswer(q.type, q.answerKey, userAnswer)
          : false,
        correctAnswer: q.answerKey,
        explanation: q.explanation,
        detailedSolution: q.detailedSolution,
      };
    });

    const totalQuestions = selectedQuestions.length;
    const score = results.filter((r) => r.correct).length;
    const percentage =
      totalQuestions > 0 ? Math.round((score / totalQuestions) * 100) : 0;
    const perfected = totalQuestions > 0 && score === totalQuestions;

    const db = this.requireDb();
    const [existing] = await db
      .select({
        attemptsCount: lessonPracticeProgress.attemptsCount,
        bestScore: lessonPracticeProgress.bestScore,
        totalQuestions: lessonPracticeProgress.totalQuestions,
        bestPercentage: lessonPracticeProgress.bestPercentage,
        perfected: lessonPracticeProgress.perfected,
      })
      .from(lessonPracticeProgress)
      .where(
        and(
          eq(lessonPracticeProgress.userId, userId),
          eq(lessonPracticeProgress.lessonId, lessonId),
        ),
      )
      .limit(1);

    const isNewBest = !existing || percentage > existing.bestPercentage;
    const nextProgress = {
      attemptsCount: (existing?.attemptsCount ?? 0) + 1,
      bestScore: isNewBest ? score : (existing?.bestScore ?? 0),
      totalQuestions: isNewBest
        ? totalQuestions
        : (existing?.totalQuestions ?? totalQuestions),
      bestPercentage: Math.max(existing?.bestPercentage ?? 0, percentage),
      perfected: Boolean(existing?.perfected || perfected),
    };

    await db.transaction(async (tx) => {
      await tx
        .insert(lessonPracticeProgress)
        .values({
          userId,
          lessonId,
          attemptsCount: nextProgress.attemptsCount,
          bestScore: nextProgress.bestScore,
          totalQuestions: nextProgress.totalQuestions,
          bestPercentage: nextProgress.bestPercentage,
          perfected: nextProgress.perfected,
          lastAttemptAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [
            lessonPracticeProgress.userId,
            lessonPracticeProgress.lessonId,
          ],
          set: {
            attemptsCount: nextProgress.attemptsCount,
            bestScore: nextProgress.bestScore,
            totalQuestions: nextProgress.totalQuestions,
            bestPercentage: nextProgress.bestPercentage,
            perfected: nextProgress.perfected,
            lastAttemptAt: new Date(),
          },
        });

      await tx.insert(learningTrailEvents).values({
        userId,
        programId: practiceSet.programId,
        lessonId: practiceSet.lessonId,
        subjectCode: practiceSet.subjectCode,
        lessonTitle: practiceSet.lessonTitle,
        eventType: perfected ? 'practice_perfected' : 'practice_submitted',
        title: perfected
          ? 'Lesson practice perfected!'
          : 'Practice score updated',
        message: perfected
          ? `Scored 100% on ${practiceSet.subjectCode} · ${practiceSet.lessonTitle}`
          : `Scored ${percentage}% (${score}/${totalQuestions}) on ${practiceSet.subjectCode} · ${practiceSet.lessonTitle}`,
        isRead: false,
      });
    });

    return {
      score,
      totalQuestions,
      percentage,
      perfected,
      progress: nextProgress,
      results,
    };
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
      detailedSolution: q.detailedSolution,
    };
  }

  async getQuestionSolution(
    userId: string,
    questionId: string,
  ): Promise<QuestionSolutionDto> {
    const q = await this.contentService.findQuestionAnswerKey(questionId);
    if (!q) throw new NotFoundException('Question not found');
    const entitled =
      q.isFreePreview ||
      (await this.paymentsService.hasActiveEntitlement(userId, q.programId));
    if (!entitled) {
      throw new ForbiddenException(
        'Subscription required to view this detailed solution',
      );
    }
    return {
      questionId: q.id,
      correctAnswer: q.answerKey,
      explanation: q.explanation,
      diagramSvg: q.diagramSvg,
      detailedSolution: q.detailedSolution,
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

    const lessonCards =
      await this.contentService.listLessonFlashcards(lessonId);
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

  async getLessonInlineQuestions(
    userId: string,
    lessonId: string,
  ) {
    const lesson = await this.contentService.findAccessibleLesson(lessonId);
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
    return this.contentService.listLessonInlineQuestions(lessonId);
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

    const lessonCards =
      await this.contentService.listLessonFlashcards(lessonId);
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
