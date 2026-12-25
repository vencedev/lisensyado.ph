import {
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { and, asc, desc, eq, gte, lt } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../db/db.module.js';
import type { Database } from '../../db/index.js';
import {
  learningMetricSnapshots,
  learningRecommendations,
} from '../../db/schema.js';
import { CoursesService } from '../courses/courses.service.js';
import { ExaminationsService } from '../examinations/examinations.service.js';
import {
  LearningService,
  toManilaDateStr,
} from '../learning/learning.service.js';
import { PracticeAttemptService } from '../learning/practice-attempt.service.js';
import { TimeSessionService } from '../learning/time-session.service.js';
import { ANALYTICS_CONFIG } from './analytics.config.js';
import type {
  AnalyticsOverviewDto,
  AnalyticsTrendPointDto,
  ReadinessEstimateDto,
  RecommendationDto,
  SubjectAnalyticsDto,
} from './analytics.dto.js';
import {
  evaluateAnalyticsAndRecommendations,
  type EngineOutput,
  type SubjectInput,
} from './recommendation-engine.js';

export interface StudentLearningContext {
  programId: string;
  readiness: {
    score: number | null;
    confidence: 'low' | 'medium' | 'high';
  };
  subjectGaps: Array<{
    subjectId: string;
    subjectName: string;
    reason: string;
  }>;
  recentStudySummary: {
    activeMinutes7d: number;
    sessions7d: number;
  };
  recommendations: Array<{
    title: string;
    targetType: string;
    targetId: string;
    reason: string;
  }>;
}

const READINESS_DISCLAIMER =
  'Readiness estimate is a transparent indicator based on recorded coverage and assessments, not a verified prediction of passing the licensure exam.';

type RecommendationRow = typeof learningRecommendations.$inferSelect;

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database | null,
    private readonly coursesService: CoursesService,
    private readonly learningService: LearningService,
    private readonly practiceAttemptService: PracticeAttemptService,
    private readonly timeSessionService: TimeSessionService,
    private readonly examinationsService: ExaminationsService,
  ) {}

  private requireDb(): Database {
    if (!this.db) {
      throw new ServiceUnavailableException('Database is not configured');
    }
    return this.db;
  }

  private async resolveAuthorizedProgram(
    userId: string,
    programId: string,
  ): Promise<{ id: string; code: string; name: string }> {
    const program = await this.coursesService.findActiveProgram(programId);
    if (!program) throw new NotFoundException('Program not found');
    const registered = await this.coursesService.isRegistered(userId, programId);
    if (!registered) throw new ForbiddenException('Program registration required');
    return program;
  }

  private toRecommendationDto(row: RecommendationRow): RecommendationDto {
    return {
      id: row.id,
      programId: row.programId,
      recommendationType: row.recommendationType,
      reasonCode: row.reasonCode,
      title: row.title,
      description: row.description,
      targetType: row.targetType,
      targetId: row.targetId,
      priority: row.priority,
      evidenceSnapshot: row.evidenceSnapshot,
      status: row.status,
      feedback: row.feedback,
      algorithmVersion: row.algorithmVersion,
      createdAt: row.createdAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
    };
  }

  private async computeEngine(
    userId: string,
    programId: string,
    programCode: string,
  ): Promise<EngineOutput> {
    const [
      overview,
      streak,
      examData,
      latestDiagnostic,
      timeMetrics,
      topicTree,
    ] =
      await Promise.all([
        this.learningService.getProgramOverview(userId, programId),
        this.learningService.getStreak(userId),
        this.examinationsService.listProgramExams(userId, programId),
        this.practiceAttemptService.getLatestDiagnosticPerformance(
          userId,
          programId,
        ),
        this.timeSessionService.getUserProgramTimeMetrics(userId, programId, 7),
        this.coursesService.listProgramTopicTree(programId),
      ]);

    const flatSubjects = topicTree.flatMap((root) => [
      root,
      ...(root.children ?? []),
    ]);
    const uniqueSubjects = Array.from(
      new Map(flatSubjects.map((s) => [s.id, s])).values(),
    );

    const subjectInputs: SubjectInput[] = uniqueSubjects.map((sub) => {
      const subLessons = overview.lessons.filter(
        (l) => l.subjectId === sub.id || l.subjectCode === sub.code,
      );
      const subCards = overview.flashcards.filter(
        (c) => c.subjectId === sub.id || c.subjectCode === sub.code,
      );
      const practiceWithAttempts = subLessons.filter(
        (l) => l.practiceAttemptsCount > 0,
      );
      const practiceAttemptsCount = practiceWithAttempts.reduce(
        (sum, l) => sum + l.practiceAttemptsCount,
        0,
      );
      const practiceBestAvgPct =
        practiceWithAttempts.length > 0
          ? Math.round(
              practiceWithAttempts.reduce(
                (sum, l) => sum + l.practiceBestPercentage,
                0,
              ) / practiceWithAttempts.length,
            )
          : null;

      const firstIncomplete = subLessons.find(
        (l) => !l.locked && !l.completed,
      );

      return {
        subjectId: sub.id,
        subjectCode: sub.code,
        subjectName: sub.name,
        lessonsCompleted: subLessons.filter((l) => l.completed).length,
        lessonsTotal: subLessons.length,
        flashcardsReviewed: subCards.filter((c) => c.lastRating !== null).length,
        flashcardsTotal: subCards.length,
        practiceAttemptsCount,
        practiceBestAvgPct,
        activeMinutes7d: timeMetrics.bySubjectMinutes7d.get(sub.id) ?? 0,
        firstIncompleteLessonId: firstIncomplete?.id ?? null,
        firstIncompleteLessonTitle: firstIncomplete?.title ?? null,
      };
    });

    const completedExams = examData.recentAttempts
      .filter(
        (a) =>
          a.status !== 'in_progress' && a.score !== null && a.totalItems > 0,
      )
      .map((a) => ({
        id: a.id,
        examId: a.examId,
        examTitle: a.examTitle,
        accuracyPct: Math.round(((a.score ?? 0) / a.totalItems) * 100),
        submittedAt: a.submittedAt,
      }));

    return evaluateAnalyticsAndRecommendations({
      programId,
      programCode,
      streakCount: streak.streakCount,
      checkedInToday: streak.checkedInToday,
      activeMinutesToday: timeMetrics.activeMinutesToday,
      activeMinutes7d: timeMetrics.activeMinutes7d,
      sessions7d: timeMetrics.sessions7d,
      activeDays7d: timeMetrics.activeDays7d,
      averageSessionMinutes: timeMetrics.averageSessionMinutes,
      subjects: subjectInputs,
      completedExams,
      latestDiagnosticScorePct: latestDiagnostic?.scorePercentage ?? null,
    });
  }

  private async persistSnapshotAndRecommendations(
    userId: string,
    programId: string,
    output: EngineOutput,
    now = new Date(),
  ): Promise<RecommendationRow[]> {
    const db = this.requireDb();
    const snapshotDate = toManilaDateStr(now);
    const expiresAt = new Date(
      now.getTime() +
        ANALYTICS_CONFIG.thresholds.recommendationTtlDays * 86_400_000,
    );

    // Record daily overall snapshot (upsert-like: replace today's row for this algorithmVersion)
    const [existingSnapshot] = await db
      .select({ id: learningMetricSnapshots.id })
      .from(learningMetricSnapshots)
      .where(
        and(
          eq(learningMetricSnapshots.userId, userId),
          eq(learningMetricSnapshots.programId, programId),
          eq(learningMetricSnapshots.snapshotDate, snapshotDate),
          eq(learningMetricSnapshots.algorithmVersion, output.algorithmVersion),
        ),
      )
      .limit(1);

    if (existingSnapshot) {
      await db
        .update(learningMetricSnapshots)
        .set({
          engagementMetrics: output.engagement as unknown as Record<string, unknown>,
          coverageMetrics: output.coverage as unknown as Record<string, unknown>,
          masteryMetrics: output.mastery as unknown as Record<string, unknown>,
          readinessScore: output.readinessScore,
          confidenceLevel: output.confidenceLevel,
        })
        .where(eq(learningMetricSnapshots.id, existingSnapshot.id));
    } else {
      await db.insert(learningMetricSnapshots).values({
        userId,
        programId,
        snapshotDate,
        subjectId: null,
        engagementMetrics: output.engagement as unknown as Record<string, unknown>,
        coverageMetrics: output.coverage as unknown as Record<string, unknown>,
        masteryMetrics: output.mastery as unknown as Record<string, unknown>,
        readinessScore: output.readinessScore,
        confidenceLevel: output.confidenceLevel,
        algorithmVersion: output.algorithmVersion,
        createdAt: now,
      });
    }

    // Expire overdue active recommendations
    await db
      .update(learningRecommendations)
      .set({ status: 'expired' })
      .where(
        and(
          eq(learningRecommendations.userId, userId),
          eq(learningRecommendations.programId, programId),
          eq(learningRecommendations.status, 'active'),
          lt(learningRecommendations.expiresAt, now),
        ),
      );

    // Load currently existing active/dismissed/completed items for deduplication
    const existingRows = await db
      .select()
      .from(learningRecommendations)
      .where(
        and(
          eq(learningRecommendations.userId, userId),
          eq(learningRecommendations.programId, programId),
          gte(learningRecommendations.expiresAt, now),
        ),
      );

    const keyOf = (reasonCode: string, targetId: string) =>
      `${reasonCode}::${targetId}`;
    const existingByKey = new Map(
      existingRows.map((row) => [keyOf(row.reasonCode, row.targetId), row]),
    );

    for (const rec of output.recommendations) {
      const k = keyOf(rec.reasonCode, rec.targetId);
      const existing = existingByKey.get(k);
      if (existing) {
        if (existing.status === 'active') {
          await db
            .update(learningRecommendations)
            .set({
              title: rec.title,
              description: rec.description,
              priority: rec.priority,
              evidenceSnapshot: rec.evidenceSnapshot,
              expiresAt,
            })
            .where(eq(learningRecommendations.id, existing.id));
        }
        continue;
      }

      await db.insert(learningRecommendations).values({
        userId,
        programId,
        recommendationType: rec.recommendationType,
        reasonCode: rec.reasonCode,
        title: rec.title,
        description: rec.description,
        targetType: rec.targetType,
        targetId: rec.targetId,
        priority: rec.priority,
        evidenceSnapshot: rec.evidenceSnapshot,
        status: 'active',
        algorithmVersion: output.algorithmVersion,
        createdAt: now,
        expiresAt,
      });
    }

    return db
      .select()
      .from(learningRecommendations)
      .where(
        and(
          eq(learningRecommendations.userId, userId),
          eq(learningRecommendations.programId, programId),
          eq(learningRecommendations.status, 'active'),
        ),
      )
      .orderBy(
        desc(learningRecommendations.priority),
        desc(learningRecommendations.createdAt),
      )
      .limit(ANALYTICS_CONFIG.thresholds.maxActiveRecommendations);
  }

  async getOverview(
    userId: string,
    programId: string,
  ): Promise<AnalyticsOverviewDto> {
    const start = Date.now();
    const program = await this.resolveAuthorizedProgram(userId, programId);
    const engine = await this.computeEngine(userId, programId, program.code);
    const recRows = await this.persistSnapshotAndRecommendations(
      userId,
      programId,
      engine,
    );
    this.logger.log(
      `Computed analytics overview program=${programId} ms=${Date.now() - start} recs=${recRows.length}`,
    );

    const readiness: ReadinessEstimateDto = {
      programId,
      readinessScore: engine.readinessScore,
      confidenceLevel: engine.confidenceLevel,
      confidenceExplanation: engine.confidenceExplanation,
      algorithmVersion: engine.algorithmVersion,
      disclaimer: READINESS_DISCLAIMER,
      engagement: engine.engagement,
      coverage: engine.coverage,
      mastery: engine.mastery,
    };

    return {
      programId,
      programCode: program.code,
      programName: program.name,
      readiness,
      subjects: engine.subjects,
      recommendations: recRows.map((r) => this.toRecommendationDto(r)),
    };
  }

  async getSubjects(
    userId: string,
    programId: string,
  ): Promise<SubjectAnalyticsDto[]> {
    const program = await this.resolveAuthorizedProgram(userId, programId);
    const engine = await this.computeEngine(userId, programId, program.code);
    return engine.subjects;
  }

  async getReadiness(
    userId: string,
    programId: string,
  ): Promise<ReadinessEstimateDto> {
    const program = await this.resolveAuthorizedProgram(userId, programId);
    const engine = await this.computeEngine(userId, programId, program.code);
    return {
      programId,
      readinessScore: engine.readinessScore,
      confidenceLevel: engine.confidenceLevel,
      confidenceExplanation: engine.confidenceExplanation,
      algorithmVersion: engine.algorithmVersion,
      disclaimer: READINESS_DISCLAIMER,
      engagement: engine.engagement,
      coverage: engine.coverage,
      mastery: engine.mastery,
    };
  }

  async getTrends(
    userId: string,
    programId: string,
    days = 14,
  ): Promise<AnalyticsTrendPointDto[]> {
    await this.resolveAuthorizedProgram(userId, programId);
    const safeDays = Math.min(90, Math.max(1, Math.floor(days)));
    const rows = await this.requireDb()
      .select()
      .from(learningMetricSnapshots)
      .where(
        and(
          eq(learningMetricSnapshots.userId, userId),
          eq(learningMetricSnapshots.programId, programId),
        ),
      )
      .orderBy(asc(learningMetricSnapshots.snapshotDate))
      .limit(safeDays);

    return rows.map((row) => ({
      snapshotDate: row.snapshotDate,
      readinessScore: row.readinessScore,
      confidenceLevel: row.confidenceLevel as 'low' | 'medium' | 'high',
      activeMinutes7d: Number(
        (row.engagementMetrics as { activeMinutes7d?: number })?.activeMinutes7d ?? 0,
      ),
      lessonsCompleted: Number(
        (row.coverageMetrics as { lessonsCompleted?: number })?.lessonsCompleted ?? 0,
      ),
      algorithmVersion: row.algorithmVersion,
    }));
  }

  async getRecommendations(
    userId: string,
    programId: string,
  ): Promise<RecommendationDto[]> {
    const program = await this.resolveAuthorizedProgram(userId, programId);
    const engine = await this.computeEngine(userId, programId, program.code);
    const rows = await this.persistSnapshotAndRecommendations(
      userId,
      programId,
      engine,
    );
    return rows.map((r) => this.toRecommendationDto(r));
  }

  async dismissRecommendation(
    userId: string,
    recommendationId: string,
  ): Promise<RecommendationDto> {
    const db = this.requireDb();
    const [existing] = await db
      .select()
      .from(learningRecommendations)
      .where(eq(learningRecommendations.id, recommendationId))
      .limit(1);
    if (!existing || existing.userId !== userId) {
      throw new NotFoundException('Recommendation not found');
    }
    const [updated] = await db
      .update(learningRecommendations)
      .set({ status: 'dismissed' })
      .where(eq(learningRecommendations.id, recommendationId))
      .returning();
    return this.toRecommendationDto(updated);
  }

  async completeRecommendation(
    userId: string,
    recommendationId: string,
  ): Promise<RecommendationDto> {
    const db = this.requireDb();
    const [existing] = await db
      .select()
      .from(learningRecommendations)
      .where(eq(learningRecommendations.id, recommendationId))
      .limit(1);
    if (!existing || existing.userId !== userId) {
      throw new NotFoundException('Recommendation not found');
    }
    const [updated] = await db
      .update(learningRecommendations)
      .set({ status: 'completed' })
      .where(eq(learningRecommendations.id, recommendationId))
      .returning();
    return this.toRecommendationDto(updated);
  }

  async submitFeedback(
    userId: string,
    recommendationId: string,
    feedback: 'useful' | 'not_useful',
    note?: string,
  ): Promise<RecommendationDto> {
    const db = this.requireDb();
    const [existing] = await db
      .select()
      .from(learningRecommendations)
      .where(eq(learningRecommendations.id, recommendationId))
      .limit(1);
    if (!existing || existing.userId !== userId) {
      throw new NotFoundException('Recommendation not found');
    }
    const [updated] = await db
      .update(learningRecommendations)
      .set({
        feedback,
        feedbackNote: note?.trim() || null,
      })
      .where(eq(learningRecommendations.id, recommendationId))
      .returning();
    return this.toRecommendationDto(updated);
  }

  /**
   * Compact, user-scoped learning context for Chat module integration.
   * Never exposes other users' or private organization data.
   */
  async getStudentLearningContext(
    userId: string,
    programId: string,
  ): Promise<StudentLearningContext> {
    const overview = await this.getOverview(userId, programId);
    return {
      programId,
      readiness: {
        score: overview.readiness.readinessScore,
        confidence: overview.readiness.confidenceLevel,
      },
      subjectGaps: overview.subjects
        .filter((s) => s.needsAttention && s.attentionReason)
        .map((s) => ({
          subjectId: s.subjectId,
          subjectName: s.subjectName,
          reason: s.attentionReason!,
        })),
      recentStudySummary: {
        activeMinutes7d: overview.readiness.engagement.activeMinutes7d,
        sessions7d: overview.readiness.engagement.sessions7d,
      },
      recommendations: overview.recommendations.slice(0, 3).map((r) => ({
        title: r.title,
        targetType: r.targetType,
        targetId: r.targetId,
        reason: r.reasonCode,
      })),
    };
  }
}
