import { Injectable } from '@nestjs/common';
import type { StaffRolePortalAccess } from '../auth/authorization.service.js';
import { ContentService } from '../content/content.service.js';
import { CoursesService } from '../courses/courses.service.js';
import { ExaminationsService } from '../examinations/examinations.service.js';
import { LearningService } from '../learning/learning.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { computeSeasonReadiness } from '../progress/progress.service.js';
import { UsersService } from '../users/users.service.js';
import type {
  AdminOverviewReportDto,
  AdminProgramReportDto,
  AdminReportVisibleSectionsDto,
} from './admin.dto.js';

const MONTHS_WINDOW = 6;

const PROGRAM_CAPABILITIES = new Set([
  'courses.manage_programs',
  'courses.manage_topics',
  'content.view',
  'content.manage',
  'leaderboards.view',
  'leaderboards.manage_schedule',
  'exams.manage_classifications',
  'program_changes.view',
  'program_changes.decide',
]);

const EXAM_CAPABILITIES = new Set([
  'leaderboards.view',
  'leaderboards.manage_schedule',
  'exams.manage_classifications',
  'content.view',
  'content.manage',
]);

const PAYMENT_CAPABILITIES = new Set([
  'payments.view_proofs',
  'payments.review_proofs',
  'payments.manage_plans',
]);

const USER_CAPABILITIES = new Set([
  'users.view',
  'users.manage_sessions',
  'program_changes.view',
  'program_changes.decide',
]);

const SUPPORT_CAPABILITIES = new Set(['support.view_threads', 'support.reply']);

function resolveVisibleSections(
  isFullAdmin: boolean,
  capabilities: string[],
): AdminReportVisibleSectionsDto {
  if (isFullAdmin) {
    return {
      programs: true,
      exams: true,
      payments: true,
      users: true,
      support: true,
    };
  }
  const hasAny = (set: Set<string>) =>
    capabilities.some((cap) => set.has(cap));
  return {
    programs: hasAny(PROGRAM_CAPABILITIES),
    exams: hasAny(EXAM_CAPABILITIES),
    payments: hasAny(PAYMENT_CAPABILITIES),
    users: hasAny(USER_CAPABILITIES),
    support: hasAny(SUPPORT_CAPABILITIES),
  };
}

function buildRecentMonths(now = new Date()): { month: string; label: string }[] {
  const manilaToday = now.toLocaleDateString('en-CA', {
    timeZone: 'Asia/Manila',
  });
  const [yearStr, monthStr] = manilaToday.split('-');
  const baseYear = Number(yearStr);
  const baseMonth = Number(monthStr) - 1;

  const months: { month: string; label: string }[] = [];
  for (let offset = MONTHS_WINDOW - 1; offset >= 0; offset -= 1) {
    const d = new Date(Date.UTC(baseYear, baseMonth - offset, 15));
    const month = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString('en-US', {
      month: 'short',
      timeZone: 'UTC',
    });
    months.push({ month, label });
  }
  return months;
}

function manilaDateDaysAgo(daysAgo: number, now = new Date()): string {
  const target = new Date(now.getTime() - daysAgo * 86_400_000);
  return target.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
}

export type AdminReportInputScope = {
  staffRole?: StaffRolePortalAccess | null;
};

@Injectable()
export class AdminReportService {
  constructor(
    private readonly usersService: UsersService,
    private readonly coursesService: CoursesService,
    private readonly contentService: ContentService,
    private readonly learningService: LearningService,
    private readonly examinationsService: ExaminationsService,
    private readonly paymentsService: PaymentsService,
  ) {}

  async getOverviewReport(
    input?: AdminReportInputScope | Date,
    maybeNow?: Date,
  ): Promise<AdminOverviewReportDto> {
    const now = input instanceof Date ? input : (maybeNow ?? new Date());
    const staffRole =
      input && !(input instanceof Date) ? (input.staffRole ?? null) : null;
    const isFullAdmin = staffRole === null;
    const portalName = isFullAdmin ? 'Admin' : staffRole.name;
    const programScope = isFullAdmin ? 'all' : staffRole.programScope;
    const allowedProgramIds =
      !isFullAdmin && programScope === 'selected'
        ? new Set(staffRole.programIds)
        : null;
    const visibleSections = resolveVisibleSections(
      isFullAdmin,
      staffRole?.capabilities ?? [],
    );

    const since30d = new Date(now.getTime() - 30 * 86_400_000);
    const since7dDateStr = manilaDateDaysAgo(6, now);
    const recentMonths = buildRecentMonths(now);

    const [
      revieweeStats,
      programCatalog,
      contentCounts,
      learningStats,
      examStats,
      paymentStats,
      supportStats,
    ] = await Promise.all([
      visibleSections.users
        ? this.usersService.getRevieweeStats(since30d)
        : Promise.resolve({
            totalReviewees: 0,
            newRevieweesLast30Days: 0,
            newRevieweesByMonth: {} as Record<string, number>,
          }),
      visibleSections.programs
        ? this.coursesService.getProgramCatalogStats()
        : Promise.resolve([]),
      visibleSections.programs
        ? this.contentService.getProgramContentCounts()
        : Promise.resolve(
            {} as Record<
              string,
              {
                lessonsTotal: number;
                questionsTotal: number;
                flashcardsTotal: number;
              }
            >,
          ),
      visibleSections.programs
        ? this.learningService.getAdminLearningStats(since7dDateStr)
        : Promise.resolve({
            activeRevieweesLast7Days: 0,
            lessonCompletionsByProgram: {} as Record<string, number>,
            flashcardReviewsByProgram: {} as Record<string, number>,
            lessonCompletionsByMonth: {} as Record<string, number>,
          }),
      visibleSections.exams
        ? this.examinationsService.getAdminExamStats()
        : Promise.resolve({
            examsTotalByProgram: {} as Record<string, number>,
            attemptsByProgram: {} as Record<
              string,
              { attemptsCount: number; averageScorePct: number | null }
            >,
            attemptsByMonth: {} as Record<string, number>,
            overallAverageScorePct: null,
          }),
      visibleSections.payments
        ? this.paymentsService.getAdminPaymentStats()
        : Promise.resolve(null),
      visibleSections.support
        ? this.paymentsService.getAdminSupportStats()
        : Promise.resolve(null),
    ]);

    const scopedCatalog = allowedProgramIds
      ? programCatalog.filter((program) => allowedProgramIds.has(program.id))
      : programCatalog;

    let totalLessonsCompleted = 0;
    let totalExamAttemptsSubmitted = 0;
    let weightedExamScoreSum = 0;
    let totalEnrolledInScope = 0;

    const programs: AdminProgramReportDto[] = scopedCatalog.map((program) => {
      const counts = contentCounts[program.id] ?? {
        lessonsTotal: 0,
        questionsTotal: 0,
        flashcardsTotal: 0,
      };
      const lessonCompletionsCount =
        learningStats.lessonCompletionsByProgram[program.id] ?? 0;
      const flashcardReviewsCount =
        learningStats.flashcardReviewsByProgram[program.id] ?? 0;
      const examAttempts = examStats.attemptsByProgram[program.id] ?? {
        attemptsCount: 0,
        averageScorePct: null,
      };
      const paymentInfo = paymentStats?.byProgram[program.id] ?? {
        revenuePhp: 0,
        activeSubscriptions: 0,
      };

      totalEnrolledInScope += program.enrolledReviewees;
      totalLessonsCompleted += lessonCompletionsCount;
      totalExamAttemptsSubmitted += examAttempts.attemptsCount;
      if (examAttempts.averageScorePct !== null) {
        weightedExamScoreSum +=
          examAttempts.averageScorePct * examAttempts.attemptsCount;
      }

      const enrolled = program.enrolledReviewees;
      const avgLessonCompletionPct =
        enrolled > 0 && counts.lessonsTotal > 0
          ? Math.min(
              100,
              Math.round(
                (lessonCompletionsCount / (enrolled * counts.lessonsTotal)) *
                  100,
              ),
            )
          : 0;

      const cappedFlashcardsReviewed =
        enrolled > 0
          ? Math.min(enrolled * counts.flashcardsTotal, flashcardReviewsCount)
          : 0;

      const readinessIndexPct = computeSeasonReadiness({
        lessonsCompleted:
          enrolled > 0
            ? Math.min(enrolled * counts.lessonsTotal, lessonCompletionsCount)
            : 0,
        lessonsTotal: enrolled * counts.lessonsTotal,
        flashcardsReviewed: cappedFlashcardsReviewed,
        flashcardsTotal: enrolled * counts.flashcardsTotal,
        averageExamPct: examAttempts.averageScorePct,
      });

      return {
        programId: program.id,
        code: program.code,
        name: program.name,
        isActive: program.isActive,
        enrolledReviewees: enrolled,
        activeSubscribers: visibleSections.payments
          ? paymentInfo.activeSubscriptions
          : 0,
        revenuePhp: visibleSections.payments ? paymentInfo.revenuePhp : 0,
        subjectsCount: program.subjectsCount,
        lessonsTotal: counts.lessonsTotal,
        questionsTotal: counts.questionsTotal,
        flashcardsTotal: counts.flashcardsTotal,
        examsTotal: examStats.examsTotalByProgram[program.id] ?? 0,
        lessonCompletionsCount,
        avgLessonCompletionPct,
        flashcardReviewsCount,
        examAttemptsCount: examAttempts.attemptsCount,
        averageExamScorePct: examAttempts.averageScorePct,
        readinessIndexPct,
      };
    });

    const monthlyRevenue = paymentStats
      ? recentMonths.map(({ month, label }) => {
          const m = paymentStats.monthlyRevenue[month] ?? {
            revenuePhp: 0,
            subscriptionsCount: 0,
            approvedProofsCount: 0,
          };
          return {
            month,
            label,
            revenuePhp: m.revenuePhp,
            subscriptionsCount: m.subscriptionsCount,
            approvedProofsCount: m.approvedProofsCount,
          };
        })
      : [];

    const activityTrend = recentMonths.map(({ month, label }) => ({
      month,
      label,
      newReviewees: revieweeStats.newRevieweesByMonth[month] ?? 0,
      lessonCompletions: learningStats.lessonCompletionsByMonth[month] ?? 0,
      examAttempts: examStats.attemptsByMonth[month] ?? 0,
    }));

    const scopedAvgExamScorePct =
      totalExamAttemptsSubmitted > 0
        ? Math.round(weightedExamScoreSum / totalExamAttemptsSubmitted)
        : examStats.overallAverageScorePct;

    return {
      generatedAt: now.toISOString(),
      scope: {
        portalName,
        isFullAdmin,
        programScope,
        programIds: isFullAdmin ? [] : staffRole.programIds,
        visibleSections,
      },
      summary: {
        totalReviewees: visibleSections.users
          ? revieweeStats.totalReviewees
          : totalEnrolledInScope,
        newRevieweesLast30Days: visibleSections.users
          ? revieweeStats.newRevieweesLast30Days
          : 0,
        activeRevieweesLast7Days: learningStats.activeRevieweesLast7Days,
        activePrograms: scopedCatalog.filter((p) => p.isActive).length,
        totalPrograms: scopedCatalog.length,
        totalLessonsCompleted,
        totalExamAttemptsSubmitted,
        averageExamScorePct: visibleSections.exams
          ? allowedProgramIds
            ? scopedAvgExamScorePct
            : examStats.overallAverageScorePct
          : null,
        totalRevenuePhp: paymentStats?.totalRevenuePhp ?? 0,
        activeSubscriptions: paymentStats?.activeSubscriptions ?? 0,
        pendingPaymentProofs: paymentStats?.pendingCount ?? 0,
        pendingPaymentValuePhp: paymentStats?.pendingPhp ?? 0,
      },
      programs,
      payments: paymentStats
        ? {
            totalRevenuePhp: paymentStats.totalRevenuePhp,
            activeSubscriptions: paymentStats.activeSubscriptions,
            approvedCount: paymentStats.approvedCount,
            approvedPhp: paymentStats.approvedPhp,
            pendingCount: paymentStats.pendingCount,
            pendingPhp: paymentStats.pendingPhp,
            rejectedCount: paymentStats.rejectedCount,
            rejectedPhp: paymentStats.rejectedPhp,
            monthlyRevenue,
          }
        : null,
      support: supportStats,
      activityTrend,
    };
  }
}
