import { describe, expect, it } from 'vitest';
import { evaluateAnalyticsAndRecommendations } from './recommendation-engine.js';

describe('evaluateAnalyticsAndRecommendations', () => {
  const diagnosticBaseline = {
    programId: 'prog-ce',
    programCode: 'CE',
    streakCount: 0,
    checkedInToday: false,
    activeMinutesToday: 0,
    activeMinutes7d: 0,
    sessions7d: 0,
    activeDays7d: 0,
    averageSessionMinutes: 0,
    subjects: [
      {
        subjectId: 'sub-1',
        subjectCode: 'MSTE',
        subjectName: 'Math & Surveying',
        lessonsCompleted: 1,
        lessonsTotal: 4,
        flashcardsReviewed: 5,
        flashcardsTotal: 10,
        practiceAttemptsCount: 0,
        practiceBestAvgPct: null,
        activeMinutes7d: 0,
        firstIncompleteLessonId: 'les-2',
        firstIncompleteLessonTitle: 'Calculus Review',
      },
    ],
    completedExams: [],
  };

  it('returns diagnostic recommendation and low confidence when data is insufficient', () => {
    const result = evaluateAnalyticsAndRecommendations({
      programId: 'prog-ce',
      programCode: 'CE',
      streakCount: 0,
      checkedInToday: false,
      activeMinutesToday: 0,
      activeMinutes7d: 0,
      sessions7d: 0,
      activeDays7d: 0,
      averageSessionMinutes: 0,
      subjects: [
        {
          subjectId: 'sub-1',
          subjectCode: 'MSTE',
          subjectName: 'Math & Surveying',
          lessonsCompleted: 0,
          lessonsTotal: 5,
          flashcardsReviewed: 0,
          flashcardsTotal: 10,
          practiceAttemptsCount: 0,
          practiceBestAvgPct: null,
          activeMinutes7d: 0,
          firstIncompleteLessonId: 'les-1',
          firstIncompleteLessonTitle: 'Calculus Review',
        },
      ],
      completedExams: [],
    });

    expect(result.readinessScore).toBeNull();
    expect(result.confidenceLevel).toBe('low');
    expect(result.recommendations[0].reasonCode).toBe('DIAGNOSTIC_GAP');
  });

  it('uses the latest Study Planner diagnostic as readiness evidence before Formal Exam results', () => {
    const withoutDiagnostic = evaluateAnalyticsAndRecommendations(
      diagnosticBaseline,
    );
    const withDiagnostic = evaluateAnalyticsAndRecommendations({
      ...diagnosticBaseline,
      latestDiagnosticScorePct: 60,
    });

    expect(withoutDiagnostic.readinessScore).toBe(31);
    expect(withDiagnostic.readinessScore).toBe(44);
    expect(withDiagnostic.confidenceExplanation).toContain(
      'latest Study Planner diagnostic',
    );
    expect(
      withDiagnostic.recommendations.some(
        (item) => item.reasonCode === 'DIAGNOSTIC_GAP',
      ),
    ).toBe(false);
  });

  it('uses Formal Exam results instead of the diagnostic fallback when available', () => {
    const input = {
      ...diagnosticBaseline,
      completedExams: [
        {
          id: 'att-1',
          examId: 'ex-1',
          examTitle: 'Mock 1',
          accuracyPct: 70,
          submittedAt: '2026-12-18T10:00:00.000Z',
        },
      ],
    };

    const withDiagnostic = evaluateAnalyticsAndRecommendations({
      ...input,
      latestDiagnosticScorePct: 100,
    });
    const withoutDiagnostic = evaluateAnalyticsAndRecommendations(input);

    expect(withDiagnostic.readinessScore).toBe(44);
    expect(withDiagnostic.readinessScore).toBe(
      withoutDiagnostic.readinessScore,
    );
  });

  it('does not allow study time (engagement) to directly inflate mastery or readiness', () => {
    const base = {
      programId: 'prog-ce',
      programCode: 'CE',
      streakCount: 3,
      checkedInToday: true,
      sessions7d: 2,
      activeDays7d: 3,
      averageSessionMinutes: 30,
      subjects: [
        {
          subjectId: 'sub-1',
          subjectCode: 'HGE',
          subjectName: 'Hydraulics & Geotech',
          lessonsCompleted: 2,
          lessonsTotal: 4,
          flashcardsReviewed: 5,
          flashcardsTotal: 10,
          practiceAttemptsCount: 2,
          practiceBestAvgPct: 60,
          activeMinutes7d: 30,
          firstIncompleteLessonId: 'les-2',
          firstIncompleteLessonTitle: 'Effective Stress',
        },
      ],
      completedExams: [
        {
          id: 'att-1',
          examId: 'ex-1',
          examTitle: 'Mock 1',
          accuracyPct: 70,
          submittedAt: '2026-12-18T10:00:00.000Z',
        },
      ],
    };

    const lowTime = evaluateAnalyticsAndRecommendations({
      ...base,
      activeMinutesToday: 10,
      activeMinutes7d: 30,
    });
    const highTime = evaluateAnalyticsAndRecommendations({
      ...base,
      activeMinutesToday: 300,
      activeMinutes7d: 1800,
    });

    expect(highTime.readinessScore).toBe(lowTime.readinessScore);
    expect(highTime.mastery).toEqual(lowTime.mastery);
    expect(highTime.coverage).toEqual(lowTime.coverage);
    expect(highTime.engagement.activeMinutes7d).toBe(1800);
    expect(lowTime.engagement.activeMinutes7d).toBe(30);
  });

  it('surfaces LOW_RECENT_ACCURACY and DECLINING_EXAM_PERFORMANCE with evidence', () => {
    const result = evaluateAnalyticsAndRecommendations({
      programId: 'prog-ce',
      programCode: 'CE',
      streakCount: 5,
      checkedInToday: true,
      activeMinutesToday: 45,
      activeMinutes7d: 240,
      sessions7d: 5,
      activeDays7d: 5,
      averageSessionMinutes: 48,
      subjects: [
        {
          subjectId: 'sub-hge',
          subjectCode: 'HGE',
          subjectName: 'Hydraulics & Geotech',
          lessonsCompleted: 5,
          lessonsTotal: 6,
          flashcardsReviewed: 10,
          flashcardsTotal: 10,
          practiceAttemptsCount: 3,
          practiceBestAvgPct: 48,
          activeMinutes7d: 120,
          firstIncompleteLessonId: 'les-es',
          firstIncompleteLessonTitle: 'Effective Stress',
        },
      ],
      completedExams: [
        {
          id: 'att-2',
          examId: 'ex-2',
          examTitle: 'Mock 2',
          accuracyPct: 58,
          submittedAt: '2026-12-18T10:00:00.000Z',
        },
        {
          id: 'att-1',
          examId: 'ex-1',
          examTitle: 'Mock 1',
          accuracyPct: 75,
          submittedAt: '2026-12-10T10:00:00.000Z',
        },
        {
          id: 'att-0',
          examId: 'ex-0',
          examTitle: 'Diagnostic',
          accuracyPct: 72,
          submittedAt: '2026-12-01T10:00:00.000Z',
        },
      ],
    });

    expect(result.confidenceLevel).toBe('high');
    const codes = result.recommendations.map((r) => r.reasonCode);
    expect(codes).toContain('DECLINING_EXAM_PERFORMANCE');
    expect(codes).toContain('LOW_RECENT_ACCURACY');
    const lowAcc = result.recommendations.find(
      (r) => r.reasonCode === 'LOW_RECENT_ACCURACY',
    )!;
    expect(lowAcc.evidenceSnapshot).toMatchObject({
      subjectCode: 'HGE',
      practiceBestAvgPct: 48,
    });
  });

  it('recommends READY_FOR_MIXED_PRACTICE when readiness and exams meet thresholds', () => {
    const result = evaluateAnalyticsAndRecommendations({
      programId: 'prog-ce',
      programCode: 'CE',
      streakCount: 7,
      checkedInToday: true,
      activeMinutesToday: 60,
      activeMinutes7d: 420,
      sessions7d: 7,
      activeDays7d: 7,
      averageSessionMinutes: 60,
      subjects: [
        {
          subjectId: 'sub-1',
          subjectCode: 'PSAD',
          subjectName: 'Structural Engineering',
          lessonsCompleted: 10,
          lessonsTotal: 10,
          flashcardsReviewed: 20,
          flashcardsTotal: 20,
          practiceAttemptsCount: 5,
          practiceBestAvgPct: 90,
          activeMinutes7d: 420,
          firstIncompleteLessonId: null,
          firstIncompleteLessonTitle: null,
        },
      ],
      completedExams: [
        {
          id: 'att-1',
          examId: 'ex-1',
          examTitle: 'Mock 1',
          accuracyPct: 88,
          submittedAt: '2026-12-18T10:00:00.000Z',
        },
      ],
    });

    expect(result.readinessScore).toBeGreaterThanOrEqual(80);
    expect(result.recommendations.map((r) => r.reasonCode)).toContain(
      'READY_FOR_MIXED_PRACTICE',
    );
  });
});
