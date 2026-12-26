import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  OnModuleInit,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { and, asc, desc, eq, gte, inArray } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../db/db.module.js';
import type { Database } from '../../db/index.js';
import { examAttemptItems, examAttempts, examQuestions, exams } from '../../db/schema.js';
import { QueuesService } from '../../infra/redis/queues.service.js';
import {
  DEFAULT_EXAM_XP_AWARD,
  EXAM_TYPES,
  EXAM_XP_PER_CORRECT_ANSWER,
  type ExamType,
} from './examinations.constants.js';
import {
  ContentService,
  parseDetailedSolutionJson,
} from '../content/content.service.js';
import { gradeAnswer } from '../content/grading.js';
import { PaymentsService } from '../payments/payments.service.js';
import type {
  ExamAttemptDetailDto,
  ExamDiagnosticDto,
  ProgramExamsDto,
  ReadinessStatusDto,
  SubjectScoreDto,
} from './examinations.dto.js';

export const DIAGNOSTIC_SCORING_VERSION = 'v1';
export const DIAGNOSTIC_MIN_SAMPLE = 3;

export function classifyDiagnosticBand(
  correct: number,
  total: number,
): 'not_enough_data' | 'needs_review' | 'developing' | 'strong' {
  if (total < DIAGNOSTIC_MIN_SAMPLE) return 'not_enough_data';
  const pct = Math.round((correct / total) * 100);
  if (pct < 60) return 'needs_review';
  if (pct < 80) return 'developing';
  return 'strong';
}

export const EXAM_GRACE_MS = 30_000;

export type ProgramSeasonExamStat = {
  userId: string;
  completedAttempts: number;
  averageExamPct: number | null;
};

export function aggregateProgramSeasonExamStats(
  attempts: Array<{
    userId: string;
    score: number | null;
    totalItems: number;
  }>,
): ProgramSeasonExamStat[] {
  const stats = new Map<
    string,
    {
      completedAttempts: number;
      scoredAttempts: number;
      scorePctTotal: number;
    }
  >();

  for (const attempt of attempts) {
    const current = stats.get(attempt.userId) ?? {
      completedAttempts: 0,
      scoredAttempts: 0,
      scorePctTotal: 0,
    };
    current.completedAttempts += 1;
    if (attempt.score !== null && attempt.totalItems > 0) {
      current.scoredAttempts += 1;
      current.scorePctTotal += (attempt.score / attempt.totalItems) * 100;
    }
    stats.set(attempt.userId, current);
  }

  return Array.from(stats, ([userId, value]) => ({
    userId,
    completedAttempts: value.completedAttempts,
    averageExamPct:
      value.scoredAttempts > 0
        ? value.scorePctTotal / value.scoredAttempts
        : null,
  }));
}

export function computeBestExamXpByUser(
  attempts: Array<{
    userId: string;
    examId: string;
    xpAward: number;
    correct: number;
  }>,
  perCorrect = EXAM_XP_PER_CORRECT_ANSWER,
): Map<string, number> {
  const bestByUser = new Map<
    string,
    Map<string, { xpAward: number; correct: number }>
  >();

  for (const attempt of attempts) {
    const bestByExam = bestByUser.get(attempt.userId) ?? new Map();
    const best = bestByExam.get(attempt.examId);
    if (!best || attempt.correct > best.correct) {
      bestByExam.set(attempt.examId, {
        xpAward: attempt.xpAward,
        correct: attempt.correct,
      });
    }
    bestByUser.set(attempt.userId, bestByExam);
  }

  const xpByUser = new Map<string, number>();
  for (const [userId, bestByExam] of bestByUser) {
    let total = 0;
    for (const best of bestByExam.values()) {
      total += best.xpAward + best.correct * perCorrect;
    }
    xpByUser.set(userId, total);
  }
  return xpByUser;
}

export function scoreAttemptItems(
  items: Array<{
    id: string;
    subjectCode: string;
    type: string;
    answerKeySnapshot: string;
    selectedAnswer: string | null;
  }>,
): {
  score: number;
  subjectBreakdown: SubjectScoreDto[];
  graded: Array<{ id: string; isCorrect: boolean }>;
} {
  let score = 0;
  const bySubject = new Map<string, { correct: number; total: number }>();
  const graded: Array<{ id: string; isCorrect: boolean }> = [];

  for (const item of items) {
    const isCorrect =
      item.selectedAnswer !== null &&
      gradeAnswer(item.type, item.answerKeySnapshot, item.selectedAnswer);
    if (isCorrect) score += 1;
    graded.push({ id: item.id, isCorrect });

    const prev = bySubject.get(item.subjectCode) ?? { correct: 0, total: 0 };
    bySubject.set(item.subjectCode, {
      correct: prev.correct + (isCorrect ? 1 : 0),
      total: prev.total + 1,
    });
  }

  const subjectBreakdown = Array.from(bySubject.entries()).map(
    ([subjectCode, counts]) => ({ subjectCode, ...counts }),
  );
  return { score, subjectBreakdown, graded };
}

@Injectable()
export class ExaminationsService implements OnModuleInit {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database | null,
    private readonly contentService: ContentService,
    private readonly paymentsService: PaymentsService,
    @Optional() private readonly queuesService?: QueuesService,
  ) {}

  onModuleInit(): void {
    this.queuesService?.registerExamExpiryHandler((attemptId) =>
      this.expireAttemptById(attemptId),
    );
  }

  async expireAttemptById(attemptId: string): Promise<void> {
    if (!this.db) return;
    const [attempt] = await this.db
      .select({
        id: examAttempts.id,
        userId: examAttempts.userId,
        status: examAttempts.status,
      })
      .from(examAttempts)
      .where(eq(examAttempts.id, attemptId))
      .limit(1);

    if (!attempt || attempt.status !== 'in_progress') return;
    await this.submitAttempt(attempt.userId, attempt.id);
  }

  private requireDb(): Database {
    if (!this.db) {
      throw new ServiceUnavailableException('Database is not configured');
    }
    return this.db;
  }

  async listProgramExams(
    userId: string,
    programId: string,
  ): Promise<ProgramExamsDto> {
    const db = this.requireDb();
    const programExams = await db
      .select({
        id: exams.id,
        title: exams.title,
        description: exams.description,
        durationMinutes: exams.durationMinutes,
        examType: exams.examType,
        isFreePreview: exams.isFreePreview,
      })
      .from(exams)
      .where(and(eq(exams.programId, programId), eq(exams.isPublished, true)))
      .orderBy(asc(exams.createdAt));

    const attempts = await db
      .select({
        id: examAttempts.id,
        examId: examAttempts.examId,
        examTitle: exams.title,
        status: examAttempts.status,
        startedAt: examAttempts.startedAt,
        expiresAt: examAttempts.expiresAt,
        submittedAt: examAttempts.submittedAt,
        score: examAttempts.score,
        totalItems: examAttempts.totalItems,
      })
      .from(examAttempts)
      .innerJoin(exams, eq(examAttempts.examId, exams.id))
      .where(
        and(eq(examAttempts.userId, userId), eq(exams.programId, programId)),
      )
      .orderBy(desc(examAttempts.startedAt))
      .limit(10);

    return {
      exams: programExams.map((e) => ({
        id: e.id,
        title: e.title,
        description: e.description,
        durationMinutes: e.durationMinutes,
        examType: EXAM_TYPES.find((t) => t === e.examType) ?? 'other',
        isFreePreview: e.isFreePreview,
      })),
      recentAttempts: attempts.map((a) => ({
        ...a,
        startedAt: a.startedAt.toISOString(),
        expiresAt: a.expiresAt.toISOString(),
        submittedAt: a.submittedAt ? a.submittedAt.toISOString() : null,
      })),
    };
  }

  async listExamClassifications(programId: string): Promise<
    Array<{
      id: string;
      title: string;
      examType: ExamType;
      isPublished: boolean;
      xpAward: number;
    }>
  > {
    const rows = await this.requireDb()
      .select({
        id: exams.id,
        title: exams.title,
        examType: exams.examType,
        isPublished: exams.isPublished,
        xpAward: exams.xpAward,
      })
      .from(exams)
      .where(eq(exams.programId, programId))
      .orderBy(asc(exams.createdAt));
    return rows.map((row) => ({
      ...row,
      examType: EXAM_TYPES.find((type) => type === row.examType) ?? 'other',
    }));
  }

  async setExamType(
    examId: string,
    examType: ExamType,
  ): Promise<{
    id: string;
    title: string;
    examType: ExamType;
    isPublished: boolean;
    xpAward: number;
  }> {
    const [updated] = await this.requireDb()
      .update(exams)
      .set({ examType })
      .where(eq(exams.id, examId))
      .returning({
        id: exams.id,
        title: exams.title,
        examType: exams.examType,
        isPublished: exams.isPublished,
        xpAward: exams.xpAward,
      });
    if (!updated) throw new NotFoundException('Exam not found');
    return {
      ...updated,
      examType: EXAM_TYPES.find((type) => type === updated.examType) ?? 'other',
    };
  }

  async setExamXpAward(
    examId: string,
    xpAward: number,
  ): Promise<{
    id: string;
    title: string;
    examType: ExamType;
    isPublished: boolean;
    xpAward: number;
  }> {
    const db = this.requireDb();
    const [updated] = await db
      .update(exams)
      .set({ xpAward })
      .where(
        and(
          eq(exams.id, examId),
          inArray(exams.examType, ['mock_board', 'evaluation']),
        ),
      )
      .returning({
        id: exams.id,
        title: exams.title,
        examType: exams.examType,
        isPublished: exams.isPublished,
        xpAward: exams.xpAward,
      });
    if (!updated) {
      const [exam] = await db
        .select({ id: exams.id })
        .from(exams)
        .where(eq(exams.id, examId));
      if (!exam) throw new NotFoundException('Exam not found');
      throw new BadRequestException(
        'XP awards can only be configured for Mock Board or Evaluation exams',
      );
    }
    return {
      ...updated,
      examType: EXAM_TYPES.find((type) => type === updated.examType) ?? 'other',
    };
  }

  async getProgramSeasonExamStats(
    programId: string,
    userIds: string[],
    startedAt: Date,
  ): Promise<ProgramSeasonExamStat[]> {
    if (userIds.length === 0) return [];
    const rows = await this.requireDb()
      .select({
        userId: examAttempts.userId,
        score: examAttempts.score,
        totalItems: examAttempts.totalItems,
      })
      .from(examAttempts)
      .innerJoin(exams, eq(examAttempts.examId, exams.id))
      .where(
        and(
          eq(exams.programId, programId),
          inArray(exams.examType, ['mock_board', 'evaluation']),
          inArray(examAttempts.userId, userIds),
          eq(examAttempts.status, 'submitted'),
          gte(examAttempts.submittedAt, startedAt),
        ),
      )
      .orderBy(asc(examAttempts.id));

    return aggregateProgramSeasonExamStats(rows);
  }

  async getLeaderboardExamStats(
    programId: string,
    userIds: string[],
    since: Date,
    options?: { subjectCode?: string; globalScope?: boolean; perCorrect?: number },
  ): Promise<{
    users: Array<{
      userId: string;
      completedAttempts: number;
      averageExamPct: number | null;
      uniqueExamsCompleted: number;
      bestExamCorrectAnswers: number;
      examXp: number;
      bestCorrectByExam: Map<string, number>;
    }>;
    flaggedAttemptsExcluded: number;
  }> {
    if (userIds.length === 0) {
      return { users: [], flaggedAttemptsExcluded: 0 };
    }
    const filters = [
      inArray(exams.examType, ['mock_board', 'evaluation']),
      inArray(examAttempts.userId, userIds),
      eq(examAttempts.status, 'submitted'),
      gte(examAttempts.submittedAt, since),
    ];
    if (!options?.globalScope) {
      filters.push(eq(exams.programId, programId));
    }

    const rows = await this.requireDb()
      .select({
        userId: examAttempts.userId,
        examId: examAttempts.examId,
        score: examAttempts.score,
        totalItems: examAttempts.totalItems,
        xpAward: exams.xpAward,
        startedAt: examAttempts.startedAt,
        submittedAt: examAttempts.submittedAt,
        subjectBreakdownJson: examAttempts.subjectBreakdownJson,
      })
      .from(examAttempts)
      .innerJoin(exams, eq(examAttempts.examId, exams.id))
      .where(and(...filters))
      .orderBy(asc(examAttempts.id));

    const MIN_VALID_DURATION_MS = 10_000;
    let flaggedAttemptsExcluded = 0;
    const validAttemptXpRows: Array<{
      userId: string;
      examId: string;
      xpAward: number;
      correct: number;
    }> = [];
    const byUser = new Map<
      string,
      {
        pctSum: number;
        completedAttempts: number;
        bestCorrectByExam: Map<string, number>;
      }
    >();

    for (const row of rows) {
      if (
        row.totalItems > 1 &&
        row.submittedAt &&
        row.submittedAt.getTime() - row.startedAt.getTime() <
          MIN_VALID_DURATION_MS
      ) {
        flaggedAttemptsExcluded += 1;
        continue;
      }

      let correct = row.score ?? 0;
      let total = row.totalItems;

      if (options?.subjectCode && row.subjectBreakdownJson) {
        try {
          const breakdown = JSON.parse(row.subjectBreakdownJson) as Array<{
            subjectCode: string;
            correct: number;
            total: number;
          }>;
          const sub = breakdown.find(
            (b) => b.subjectCode === options.subjectCode,
          );
          if (!sub || sub.total <= 0) continue;
          correct = sub.correct;
          total = sub.total;
        } catch {
          continue;
        }
      }

      if (total <= 0 || row.score === null) continue;
      const pct = Math.round((correct / total) * 10000) / 100;

      const entry = byUser.get(row.userId) ?? {
        pctSum: 0,
        completedAttempts: 0,
        bestCorrectByExam: new Map<string, number>(),
      };
      entry.pctSum += pct;
      entry.completedAttempts += 1;
      validAttemptXpRows.push({
        userId: row.userId,
        examId: row.examId,
        xpAward: row.xpAward,
        correct,
      });
      const prevBest = entry.bestCorrectByExam.get(row.examId) ?? 0;
      if (correct > prevBest) {
        entry.bestCorrectByExam.set(row.examId, correct);
      } else if (!entry.bestCorrectByExam.has(row.examId)) {
        entry.bestCorrectByExam.set(row.examId, correct);
      }
      byUser.set(row.userId, entry);
    }

    const users: Array<{
      userId: string;
      completedAttempts: number;
      averageExamPct: number | null;
      uniqueExamsCompleted: number;
      bestExamCorrectAnswers: number;
      examXp: number;
      bestCorrectByExam: Map<string, number>;
    }> = [];
    const examXpByUser = computeBestExamXpByUser(validAttemptXpRows, options?.perCorrect);

    for (const [uid, entry] of byUser.entries()) {
      let bestCorrectSum = 0;
      for (const val of entry.bestCorrectByExam.values()) {
        bestCorrectSum += val;
      }
      users.push({
        userId: uid,
        completedAttempts: entry.completedAttempts,
        averageExamPct:
          entry.completedAttempts > 0
            ? Math.round((entry.pctSum / entry.completedAttempts) * 100) / 100
            : null,
        uniqueExamsCompleted: entry.bestCorrectByExam.size,
        bestExamCorrectAnswers: bestCorrectSum,
        bestCorrectByExam: entry.bestCorrectByExam,
        examXp: examXpByUser.get(uid) ?? 0,
      });
    }

    return { users, flaggedAttemptsExcluded };
  }

  async startAttempt(
    userId: string,
    examId: string,
  ): Promise<ExamAttemptDetailDto> {
    const db = this.requireDb();
    const [exam] = await db
      .select()
      .from(exams)
      .where(and(eq(exams.id, examId), eq(exams.isPublished, true)))
      .limit(1);

    if (!exam) {
      throw new NotFoundException('Exam not found');
    }
    if (!exam.isFreePreview) {
      const entitled = await this.paymentsService.hasActiveEntitlement(
        userId,
        exam.programId,
      );
      if (!entitled) {
        throw new ForbiddenException('Active subscription required');
      }
    }

    const allCandidates = await this.contentService.listExamCandidateQuestions(
      exam.programId,
    );
    const linkedQuestionRows = await db
      .select({
        questionId: examQuestions.questionId,
        sortOrder: examQuestions.sortOrder,
      })
      .from(examQuestions)
      .where(eq(examQuestions.examId, exam.id))
      .orderBy(asc(examQuestions.sortOrder));

    const candidates =
      linkedQuestionRows.length > 0
        ? linkedQuestionRows
            .map((row) => allCandidates.find((c) => c.id === row.questionId))
            .filter((c): c is (typeof allCandidates)[number] => Boolean(c))
        : allCandidates;

    if (candidates.length === 0) {
      throw new BadRequestException('Exam has no questions yet');
    }

    const startedAt = new Date();
    const expiresAt = new Date(
      startedAt.getTime() + exam.durationMinutes * 60 * 1000,
    );

    const attemptId = await db.transaction(async (tx) => {
      const [attempt] = await tx
        .insert(examAttempts)
        .values({
          examId: exam.id,
          userId,
          status: 'in_progress',
          startedAt,
          expiresAt,
          totalItems: candidates.length,
        })
        .returning({ id: examAttempts.id });

      await tx.insert(examAttemptItems).values(
        candidates.map((q, idx) => ({
          attemptId: attempt.id,
          questionId: q.id,
          questionVersion: q.version,
          subjectCode: q.subjectCode,
          type: q.type,
          promptSnapshot: q.prompt,
          diagramSvgSnapshot: q.diagramSvg,
          choicesSnapshotJson: q.choicesJson,
          answerKeySnapshot: q.answerKey,
          explanationSnapshot: q.explanation,
          detailedSolutionSnapshotJson: q.detailedSolutionJson,
          sortOrder: idx + 1,
        })),
      );
      return attempt.id;
    });

    await this.queuesService?.scheduleExamExpiry(
      attemptId,
      exam.durationMinutes * 60_000 + EXAM_GRACE_MS,
    );

    return this.getAttempt(userId, attemptId);
  }

  async getAttempt(
    userId: string,
    attemptId: string,
  ): Promise<ExamAttemptDetailDto> {
    const db = this.requireDb();
    const [row] = await db
      .select({
        id: examAttempts.id,
        examId: examAttempts.examId,
        examTitle: exams.title,
        userId: examAttempts.userId,
        status: examAttempts.status,
        startedAt: examAttempts.startedAt,
        expiresAt: examAttempts.expiresAt,
        submittedAt: examAttempts.submittedAt,
        score: examAttempts.score,
        totalItems: examAttempts.totalItems,
        subjectBreakdownJson: examAttempts.subjectBreakdownJson,
      })
      .from(examAttempts)
      .innerJoin(exams, eq(examAttempts.examId, exams.id))
      .where(eq(examAttempts.id, attemptId))
      .limit(1);

    if (!row || row.userId !== userId) {
      throw new NotFoundException('Exam attempt not found');
    }

    if (
      row.status === 'in_progress' &&
      Date.now() > row.expiresAt.getTime() + EXAM_GRACE_MS
    ) {
      return this.submitAttempt(userId, attemptId);
    }

    const items = await db
      .select()
      .from(examAttemptItems)
      .where(eq(examAttemptItems.attemptId, attemptId))
      .orderBy(asc(examAttemptItems.sortOrder));

    const finalized = row.status !== 'in_progress';
    return {
      id: row.id,
      examId: row.examId,
      examTitle: row.examTitle,
      status: row.status,
      startedAt: row.startedAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
      submittedAt: row.submittedAt ? row.submittedAt.toISOString() : null,
      score: row.score,
      totalItems: row.totalItems,
      subjectBreakdown: row.subjectBreakdownJson
        ? (JSON.parse(row.subjectBreakdownJson) as SubjectScoreDto[])
        : [],
      items: items.map((item) => ({
        questionId: item.questionId ?? item.id,
        subjectCode: item.subjectCode,
        type: item.type,
        prompt: item.promptSnapshot,
        diagramSvg: item.diagramSvgSnapshot ?? null,
        choices: item.choicesSnapshotJson
          ? (JSON.parse(item.choicesSnapshotJson) as string[])
          : [],
        selectedAnswer: item.selectedAnswer,
        isCorrect: finalized ? item.isCorrect : null,
        correctAnswer: finalized ? item.answerKeySnapshot : null,
        explanation: finalized ? (item.explanationSnapshot ?? null) : null,
        detailedSolution: finalized
          ? parseDetailedSolutionJson(item.detailedSolutionSnapshotJson)
          : null,
      })),
    };
  }

  async saveAnswer(
    userId: string,
    attemptId: string,
    questionId: string,
    answer: string,
  ): Promise<void> {
    const db = this.requireDb();
    const [attempt] = await db
      .select({
        id: examAttempts.id,
        userId: examAttempts.userId,
        status: examAttempts.status,
        expiresAt: examAttempts.expiresAt,
      })
      .from(examAttempts)
      .where(eq(examAttempts.id, attemptId))
      .limit(1);

    if (!attempt || attempt.userId !== userId) {
      throw new NotFoundException('Exam attempt not found');
    }
    if (attempt.status !== 'in_progress') {
      throw new ConflictException('Exam attempt is already finalized');
    }
    if (Date.now() > attempt.expiresAt.getTime() + EXAM_GRACE_MS) {
      await this.submitAttempt(userId, attemptId);
      throw new ConflictException('Exam attempt has expired');
    }

    await db
      .update(examAttemptItems)
      .set({ selectedAnswer: answer, answeredAt: new Date() })
      .where(
        and(
          eq(examAttemptItems.attemptId, attemptId),
          eq(examAttemptItems.questionId, questionId),
        ),
      );
  }

  async submitAttempt(
    userId: string,
    attemptId: string,
  ): Promise<ExamAttemptDetailDto> {
    const db = this.requireDb();
    await db.transaction(async (tx) => {
      const [attempt] = await tx
        .select()
        .from(examAttempts)
        .where(eq(examAttempts.id, attemptId))
        .limit(1);

      if (!attempt || attempt.userId !== userId) {
        throw new NotFoundException('Exam attempt not found');
      }
      if (attempt.status !== 'in_progress') {
        return;
      }

      const items = await tx
        .select({
          id: examAttemptItems.id,
          subjectCode: examAttemptItems.subjectCode,
          type: examAttemptItems.type,
          answerKeySnapshot: examAttemptItems.answerKeySnapshot,
          selectedAnswer: examAttemptItems.selectedAnswer,
        })
        .from(examAttemptItems)
        .where(eq(examAttemptItems.attemptId, attemptId));

      const { score, subjectBreakdown, graded } = scoreAttemptItems(items);
      const now = new Date();
      const status =
        now.getTime() > attempt.expiresAt.getTime() + EXAM_GRACE_MS
          ? 'expired'
          : 'submitted';

      for (const g of graded) {
        await tx
          .update(examAttemptItems)
          .set({ isCorrect: g.isCorrect })
          .where(eq(examAttemptItems.id, g.id));
      }

      await tx
        .update(examAttempts)
        .set({
          status,
          score,
          submittedAt: now,
          subjectBreakdownJson: JSON.stringify(subjectBreakdown),
        })
        .where(
          and(
            eq(examAttempts.id, attemptId),
            eq(examAttempts.status, 'in_progress'),
          ),
        );
    });

    await this.queuesService?.cancelExamExpiry(attemptId);
    return this.getAttempt(userId, attemptId);
  }

  async createProgramExam(
    programId: string,
    input: {
      title: string;
      description: string;
      durationMinutes: number;
      examType: ExamType;
      xpAward?: number;
      isFreePreview?: boolean;
      isPublished?: boolean;
      questionIds?: string[];
    },
  ): Promise<{
    id: string;
    title: string;
    examType: ExamType;
    isPublished: boolean;
    xpAward: number;
  }> {
    const db = this.requireDb();
    const selectedQuestionIds = [...new Set(input.questionIds ?? [])];
    if (selectedQuestionIds.length > 0) {
      const candidates =
        await this.contentService.listExamCandidateQuestions(programId);
      const validIds = new Set(candidates.map((c) => c.id));
      const invalid = selectedQuestionIds.filter((id) => !validIds.has(id));
      if (invalid.length > 0) {
        throw new BadRequestException(
          'All selected questions must belong to this Program',
        );
      }
    }

    const created = await db.transaction(async (tx) => {
      const [exam] = await tx
        .insert(exams)
        .values({
          programId,
          title: input.title.trim(),
          description: input.description.trim(),
          durationMinutes: input.durationMinutes,
          examType: input.examType,
          xpAward: input.xpAward ?? DEFAULT_EXAM_XP_AWARD,
          isFreePreview: input.isFreePreview ?? false,
          isPublished: input.isPublished ?? true,
        })
        .returning({
          id: exams.id,
          title: exams.title,
          examType: exams.examType,
          isPublished: exams.isPublished,
          xpAward: exams.xpAward,
        });

      if (selectedQuestionIds.length > 0) {
        await tx.insert(examQuestions).values(
          selectedQuestionIds.map((questionId, index) => ({
            examId: exam.id,
            questionId,
            sortOrder: index + 1,
          })),
        );
      }
      return exam;
    });

    return {
      id: created.id,
      title: created.title,
      examType: EXAM_TYPES.find((type) => type === created.examType) ?? 'other',
      isPublished: created.isPublished,
      xpAward: created.xpAward,
    };
  }

  async getAdminExamStats(): Promise<{
    examsTotalByProgram: Record<string, number>;
    attemptsByProgram: Record<
      string,
      { attemptsCount: number; averageScorePct: number | null }
    >;
    attemptsByMonth: Record<string, number>;
    overallAverageScorePct: number | null;
  }> {
    const db = this.requireDb();
    const [examRows, attemptRows] = await Promise.all([
      db
        .select({
          programId: exams.programId,
        })
        .from(exams)
        .where(eq(exams.isPublished, true)),
      db
        .select({
          programId: exams.programId,
          score: examAttempts.score,
          totalItems: examAttempts.totalItems,
          submittedAt: examAttempts.submittedAt,
          startedAt: examAttempts.startedAt,
        })
        .from(examAttempts)
        .innerJoin(exams, eq(examAttempts.examId, exams.id))
        .where(eq(examAttempts.status, 'submitted')),
    ]);

    const examsTotalByProgram: Record<string, number> = {};
    for (const row of examRows) {
      examsTotalByProgram[row.programId] =
        (examsTotalByProgram[row.programId] ?? 0) + 1;
    }

    const progAcc = new Map<
      string,
      { attemptsCount: number; pctSum: number; pctCount: number }
    >();
    const attemptsByMonth: Record<string, number> = {};
    let totalPctSum = 0;
    let totalPctCount = 0;

    for (const row of attemptRows) {
      const entry = progAcc.get(row.programId) ?? {
        attemptsCount: 0,
        pctSum: 0,
        pctCount: 0,
      };
      entry.attemptsCount += 1;
      if (row.score !== null && row.totalItems > 0) {
        const pct = (row.score / row.totalItems) * 100;
        entry.pctSum += pct;
        entry.pctCount += 1;
        totalPctSum += pct;
        totalPctCount += 1;
      }
      progAcc.set(row.programId, entry);

      const refDate = row.submittedAt ?? row.startedAt;
      const monthKey = refDate
        .toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
        .slice(0, 7);
      attemptsByMonth[monthKey] = (attemptsByMonth[monthKey] ?? 0) + 1;
    }

    const attemptsByProgram: Record<
      string,
      { attemptsCount: number; averageScorePct: number | null }
    > = {};
    for (const [programId, entry] of progAcc.entries()) {
      attemptsByProgram[programId] = {
        attemptsCount: entry.attemptsCount,
        averageScorePct:
          entry.pctCount > 0 ? Math.round(entry.pctSum / entry.pctCount) : null,
      };
    }

    return {
      examsTotalByProgram,
      attemptsByProgram,
      attemptsByMonth,
      overallAverageScorePct:
        totalPctCount > 0 ? Math.round(totalPctSum / totalPctCount) : null,
    };
  }

  async getAttemptDiagnostic(
    userId: string,
    attemptId: string,
  ): Promise<ExamDiagnosticDto> {
    const db = this.requireDb();
    const [row] = await db
      .select({
        id: examAttempts.id,
        userId: examAttempts.userId,
        examId: examAttempts.examId,
        status: examAttempts.status,
        score: examAttempts.score,
        totalItems: examAttempts.totalItems,
        submittedAt: examAttempts.submittedAt,
        subjectBreakdownJson: examAttempts.subjectBreakdownJson,
        examTitle: exams.title,
        examType: exams.examType,
      })
      .from(examAttempts)
      .innerJoin(exams, eq(examAttempts.examId, exams.id))
      .where(eq(examAttempts.id, attemptId))
      .limit(1);

    if (!row || row.userId !== userId) {
      throw new NotFoundException('Exam attempt not found');
    }
    if (row.status === 'in_progress') {
      throw new BadRequestException(
        'Diagnostic report is available only after submitting the attempt.',
      );
    }

    let breakdown: SubjectScoreDto[] = [];
    if (row.subjectBreakdownJson) {
      try {
        const parsed = JSON.parse(row.subjectBreakdownJson) as unknown;
        if (Array.isArray(parsed)) {
          breakdown = parsed as SubjectScoreDto[];
        }
      } catch {
        breakdown = [];
      }
    }

    const previousRows = await db
      .select({
        id: examAttempts.id,
        score: examAttempts.score,
        totalItems: examAttempts.totalItems,
        submittedAt: examAttempts.submittedAt,
      })
      .from(examAttempts)
      .where(
        and(
          eq(examAttempts.userId, userId),
          eq(examAttempts.examId, row.examId),
        ),
      )
      .orderBy(desc(examAttempts.submittedAt));

    const previousAttempts = previousRows
      .filter((r) => r.id !== row.id && r.score !== null && r.totalItems > 0)
      .map((r) => ({
        attemptId: r.id,
        score: r.score,
        totalItems: r.totalItems,
        accuracyPct: Math.round(((r.score ?? 0) / r.totalItems) * 100),
        submittedAt: r.submittedAt ? r.submittedAt.toISOString() : null,
      }));

    const accuracyPct =
      row.totalItems > 0
        ? Math.round(((row.score ?? 0) / row.totalItems) * 100)
        : 0;

    return {
      attemptId: row.id,
      examId: row.examId,
      examTitle: row.examTitle,
      examType: EXAM_TYPES.find((t) => t === row.examType) ?? 'other',
      scoringVersion: DIAGNOSTIC_SCORING_VERSION,
      disclaimer:
        'This readiness check is a learning diagnostic based on provisional thresholds (<60% Needs review, 60–79% Developing, 80%+ Strong), not an official licensure exam prediction.',
      score: row.score,
      totalItems: row.totalItems,
      accuracyPct,
      submittedAt: row.submittedAt ? row.submittedAt.toISOString() : null,
      subjects: breakdown.map((s) => ({
        subjectCode: s.subjectCode,
        correct: s.correct,
        total: s.total,
        accuracyPct: s.total > 0 ? Math.round((s.correct / s.total) * 100) : 0,
        band: classifyDiagnosticBand(s.correct, s.total),
      })),
      previousAttempts,
    };
  }

  /**
   * Trustworthy read-only diagnosis status for a Program.
   * ONLY `status = 'submitted'` attempts of `examType = 'readiness_check'` qualify.
   * Expired, in-progress, and other exam types never qualify.
   */
  async getReadinessStatus(
    userId: string,
    programId: string,
  ): Promise<ReadinessStatusDto> {
    const db = this.requireDb();
    const publishedChecks = await db
      .select({
        id: exams.id,
        title: exams.title,
        description: exams.description,
        durationMinutes: exams.durationMinutes,
        examType: exams.examType,
        isFreePreview: exams.isFreePreview,
      })
      .from(exams)
      .where(
        and(
          eq(exams.programId, programId),
          eq(exams.examType, 'readiness_check'),
          eq(exams.isPublished, true),
        ),
      )
      .orderBy(asc(exams.createdAt));

    const activeExam = publishedChecks[0] ?? null;

    let availability: 'available' | 'locked' | 'unavailable' = 'unavailable';
    let availabilityReason: string | null =
      'No Readiness Check exam is currently published for this program. You can continue studying normally.';

    if (activeExam) {
      if (activeExam.isFreePreview) {
        availability = 'available';
        availabilityReason = null;
      } else {
        const entitled = await this.paymentsService.hasActiveEntitlement(
          userId,
          programId,
        );
        if (entitled) {
          availability = 'available';
          availabilityReason = null;
        } else {
          availability = 'locked';
          availabilityReason =
            'This Readiness Check requires an active subscription. Your lessons and free preview content remain accessible.';
        }
      }
    }

    const submittedRows = await db
      .select({
        id: examAttempts.id,
        score: examAttempts.score,
        totalItems: examAttempts.totalItems,
        submittedAt: examAttempts.submittedAt,
      })
      .from(examAttempts)
      .innerJoin(exams, eq(examAttempts.examId, exams.id))
      .where(
        and(
          eq(examAttempts.userId, userId),
          eq(exams.programId, programId),
          eq(exams.examType, 'readiness_check'),
          eq(examAttempts.status, 'submitted'),
        ),
      )
      .orderBy(desc(examAttempts.submittedAt));

    const latest = submittedRows[0] ?? null;
    const latestAccuracyPct =
      latest && latest.score !== null && latest.totalItems > 0
        ? Math.round((latest.score / latest.totalItems) * 100)
        : null;

    return {
      programId,
      completed: submittedRows.length > 0,
      availability,
      availabilityReason,
      exam: activeExam
        ? {
            id: activeExam.id,
            title: activeExam.title,
            description: activeExam.description,
            durationMinutes: activeExam.durationMinutes,
            examType: 'readiness_check',
            isFreePreview: activeExam.isFreePreview,
          }
        : null,
      latestSubmittedAttemptId: latest?.id ?? null,
      latestSubmittedAt: latest?.submittedAt
        ? latest.submittedAt.toISOString()
        : null,
      latestScore: latest?.score ?? null,
      latestTotalItems: latest?.totalItems ?? null,
      latestAccuracyPct,
      submittedAttemptCount: submittedRows.length,
    };
  }
}
