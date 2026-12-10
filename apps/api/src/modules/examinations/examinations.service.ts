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
import { examAttemptItems, examAttempts, exams } from '../../db/schema.js';
import { QueuesService } from '../../infra/redis/queues.service.js';
import { EXAM_TYPES, type ExamType } from './examinations.constants.js';
import { ContentService } from '../content/content.service.js';
import { gradeAnswer } from '../content/grading.js';
import { PaymentsService } from '../payments/payments.service.js';
import type {
  ExamAttemptDetailDto,
  ProgramExamsDto,
  SubjectScoreDto,
} from './examinations.dto.js';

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
      exams: programExams,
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
    }>
  > {
    const rows = await this.requireDb()
      .select({
        id: exams.id,
        title: exams.title,
        examType: exams.examType,
        isPublished: exams.isPublished,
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
      });
    if (!updated) throw new NotFoundException('Exam not found');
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

    const candidates = await this.contentService.listExamCandidateQuestions(
      exam.programId,
    );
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
          choicesSnapshotJson: q.choicesJson,
          answerKeySnapshot: q.answerKey,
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
        questionId: item.questionId,
        subjectCode: item.subjectCode,
        type: item.type,
        prompt: item.promptSnapshot,
        choices: item.choicesSnapshotJson
          ? (JSON.parse(item.choicesSnapshotJson) as string[])
          : [],
        selectedAnswer: item.selectedAnswer,
        isCorrect: finalized ? item.isCorrect : null,
        correctAnswer: finalized ? item.answerKeySnapshot : null,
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
}
