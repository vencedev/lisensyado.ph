import { describe, expect, it, vi } from 'vitest';
import { AdminReportService } from './admin-report.service.js';

describe('AdminReportService', () => {
  it('reconciles summary KPIs, per-program progress, payments, and 6-month trends', async () => {
    const usersService = {
      getRevieweeStats: vi.fn().mockResolvedValue({
        totalReviewees: 12,
        newRevieweesLast30Days: 4,
        newRevieweesByMonth: {
          '2026-11': 3,
          '2026-12': 4,
        },
      }),
    };
    const coursesService = {
      getProgramCatalogStats: vi.fn().mockResolvedValue([
        {
          id: 'prog-ce',
          code: 'CE',
          name: 'Civil Engineering',
          isActive: true,
          enrolledReviewees: 10,
          subjectsCount: 3,
        },
        {
          id: 'prog-me',
          code: 'ME',
          name: 'Mechanical Engineering',
          isActive: false,
          enrolledReviewees: 2,
          subjectsCount: 2,
        },
      ]),
    };
    const contentService = {
      getProgramContentCounts: vi.fn().mockResolvedValue({
        'prog-ce': {
          lessonsTotal: 10,
          questionsTotal: 50,
          flashcardsTotal: 20,
        },
      }),
    };
    const learningService = {
      getAdminLearningStats: vi.fn().mockResolvedValue({
        activeRevieweesLast7Days: 6,
        lessonCompletionsByProgram: { 'prog-ce': 40 },
        flashcardReviewsByProgram: { 'prog-ce': 80 },
        lessonCompletionsByMonth: { '2026-11': 15, '2026-12': 25 },
      }),
    };
    const examinationsService = {
      getAdminExamStats: vi.fn().mockResolvedValue({
        examsTotalByProgram: { 'prog-ce': 2 },
        attemptsByProgram: {
          'prog-ce': { attemptsCount: 5, averageScorePct: 82 },
        },
        attemptsByMonth: { '2026-12': 5 },
        overallAverageScorePct: 82,
      }),
    };
    const paymentsService = {
      getAdminPaymentStats: vi.fn().mockResolvedValue({
        totalRevenuePhp: 7500,
        activeSubscriptions: 5,
        approvedCount: 5,
        approvedPhp: 7500,
        pendingCount: 2,
        pendingPhp: 3000,
        rejectedCount: 1,
        rejectedPhp: 1500,
        byProgram: {
          'prog-ce': { revenuePhp: 7500, activeSubscriptions: 5 },
        },
        monthlyRevenue: {
          '2026-11': {
            revenuePhp: 3000,
            subscriptionsCount: 2,
            approvedProofsCount: 2,
          },
          '2026-12': {
            revenuePhp: 4500,
            subscriptionsCount: 3,
            approvedProofsCount: 3,
          },
        },
      }),
      getAdminSupportStats: vi.fn().mockResolvedValue({
        totalThreads: 2,
        awaitingReplyCount: 1,
        messagesLast7Days: 5,
      }),
    };

    const service = new AdminReportService(
      usersService as never,
      coursesService as never,
      contentService as never,
      learningService as never,
      examinationsService as never,
      paymentsService as never,
    );

    const report = await service.getOverviewReport(
      new Date('2026-12-14T02:00:00Z'),
    );

    expect(report.scope).toEqual({
      portalName: 'Admin',
      isFullAdmin: true,
      programScope: 'all',
      programIds: [],
      visibleSections: {
        programs: true,
        exams: true,
        payments: true,
        users: true,
        support: true,
      },
    });

    expect(report.summary).toEqual({
      totalReviewees: 12,
      newRevieweesLast30Days: 4,
      activeRevieweesLast7Days: 6,
      activePrograms: 1,
      totalPrograms: 2,
      totalLessonsCompleted: 40,
      totalExamAttemptsSubmitted: 5,
      averageExamScorePct: 82,
      totalRevenuePhp: 7500,
      activeSubscriptions: 5,
      pendingPaymentProofs: 2,
      pendingPaymentValuePhp: 3000,
    });

    expect(report.programs).toHaveLength(2);
    expect(report.programs[0]).toMatchObject({
      programId: 'prog-ce',
      code: 'CE',
      enrolledReviewees: 10,
      activeSubscribers: 5,
      revenuePhp: 7500,
      avgLessonCompletionPct: 40,
      averageExamScorePct: 82,
      readinessIndexPct: 55,
    });
    expect(report.programs[1]).toMatchObject({
      programId: 'prog-me',
      code: 'ME',
      enrolledReviewees: 2,
      revenuePhp: 0,
      avgLessonCompletionPct: 0,
      averageExamScorePct: null,
      readinessIndexPct: 0,
    });

    expect(report.payments.monthlyRevenue).toHaveLength(6);
    expect(report.payments.monthlyRevenue[5]).toEqual({
      month: '2026-12',
      label: 'Dec',
      revenuePhp: 4500,
      subscriptionsCount: 3,
      approvedProofsCount: 3,
    });

    expect(report.activityTrend).toHaveLength(6);
    expect(report.activityTrend[5]).toEqual({
      month: '2026-12',
      label: 'Dec',
      newReviewees: 4,
      lessonCompletions: 25,
      examAttempts: 5,
    });
  });

  it('scopes report data and hides unauthorized sections for a Staff Role', async () => {
    const usersService = { getRevieweeStats: vi.fn() };
    const coursesService = {
      getProgramCatalogStats: vi.fn().mockResolvedValue([
        {
          id: 'prog-ce',
          code: 'CE',
          name: 'Civil Engineering',
          isActive: true,
          enrolledReviewees: 10,
          subjectsCount: 3,
        },
        {
          id: 'prog-me',
          code: 'ME',
          name: 'Mechanical Engineering',
          isActive: true,
          enrolledReviewees: 5,
          subjectsCount: 2,
        },
      ]),
    };
    const contentService = {
      getProgramContentCounts: vi.fn().mockResolvedValue({
        'prog-ce': {
          lessonsTotal: 10,
          questionsTotal: 50,
          flashcardsTotal: 20,
        },
      }),
    };
    const learningService = {
      getAdminLearningStats: vi.fn().mockResolvedValue({
        activeRevieweesLast7Days: 6,
        lessonCompletionsByProgram: { 'prog-ce': 40, 'prog-me': 20 },
        flashcardReviewsByProgram: { 'prog-ce': 80 },
        lessonCompletionsByMonth: { '2026-12': 40 },
      }),
    };
    const examinationsService = {
      getAdminExamStats: vi.fn().mockResolvedValue({
        examsTotalByProgram: { 'prog-ce': 2, 'prog-me': 1 },
        attemptsByProgram: {
          'prog-ce': { attemptsCount: 5, averageScorePct: 82 },
          'prog-me': { attemptsCount: 3, averageScorePct: 60 },
        },
        attemptsByMonth: { '2026-12': 5 },
        overallAverageScorePct: 74,
      }),
    };
    const paymentsService = {
      getAdminPaymentStats: vi.fn(),
      getAdminSupportStats: vi.fn(),
    };

    const service = new AdminReportService(
      usersService as never,
      coursesService as never,
      contentService as never,
      learningService as never,
      examinationsService as never,
      paymentsService as never,
    );

    const report = await service.getOverviewReport(
      {
        staffRole: {
          id: 'role-1',
          name: 'CE Instructor',
          programScope: 'selected',
          programIds: ['prog-ce'],
          capabilities: ['content.view', 'content.manage'],
          navigationOrder: ['/admin/content'],
          navigation: [{ href: '/admin/content', label: 'Review Materials' }],
        },
      },
      new Date('2026-12-14T02:00:00Z'),
    );

    expect(usersService.getRevieweeStats).not.toHaveBeenCalled();
    expect(paymentsService.getAdminPaymentStats).not.toHaveBeenCalled();
    expect(paymentsService.getAdminSupportStats).not.toHaveBeenCalled();
    expect(report.scope).toEqual({
      portalName: 'CE Instructor',
      isFullAdmin: false,
      programScope: 'selected',
      programIds: ['prog-ce'],
      visibleSections: {
        programs: true,
        exams: true,
        payments: false,
        users: false,
        support: false,
      },
    });
    expect(report.payments).toBeNull();
    expect(report.support).toBeNull();
    expect(report.programs).toHaveLength(1);
    expect(report.programs[0]).toMatchObject({
      programId: 'prog-ce',
      revenuePhp: 0,
      activeSubscribers: 0,
      averageExamScorePct: 82,
    });
    expect(report.summary.totalReviewees).toBe(10);
    expect(report.summary.averageExamScorePct).toBe(82);
  });
});
