import {
  ANALYTICS_CONFIG,
  type RecommendationReasonCode,
} from './analytics.config.js';

export type ConfidenceLevel = 'low' | 'medium' | 'high';
export type RecommendationType =
  | 'lesson'
  | 'flashcards'
  | 'practice'
  | 'diagnostic'
  | 'mixed_exam';

export interface SubjectInput {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  lessonsCompleted: number;
  lessonsTotal: number;
  flashcardsReviewed: number;
  flashcardsTotal: number;
  practiceAttemptsCount: number;
  practiceBestAvgPct: number | null;
  activeMinutes7d: number;
  firstIncompleteLessonId: string | null;
  firstIncompleteLessonTitle: string | null;
}

export interface ExamAttemptInput {
  id: string;
  examId: string;
  examTitle: string;
  accuracyPct: number;
  submittedAt: string | null;
}

export interface EngineInput {
  programId: string;
  programCode: string;
  streakCount: number;
  checkedInToday: boolean;
  activeMinutesToday: number;
  activeMinutes7d: number;
  sessions7d: number;
  activeDays7d: number;
  averageSessionMinutes: number;
  subjects: SubjectInput[];
  completedExams: ExamAttemptInput[];
  latestDiagnosticScorePct?: number | null;
}

export interface EngagementMetrics {
  activeMinutesToday: number;
  activeMinutes7d: number;
  sessions7d: number;
  activeDays7d: number;
  averageSessionMinutes: number;
  streakCount: number;
}

export interface CoverageMetrics {
  lessonsCompleted: number;
  lessonsTotal: number;
  lessonsCoveragePct: number;
  flashcardsReviewed: number;
  flashcardsTotal: number;
  flashcardsCoveragePct: number;
  topicsStarted: number;
  topicsTotal: number;
}

export interface MasteryMetrics {
  practiceAttemptsCount: number;
  practiceAveragePct: number | null;
  examsCompleted: number;
  averageExamPct: number | null;
  latestExamPct: number | null;
  examTrendDeltaPct: number | null;
}

export interface SubjectAnalyticsResult {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  engagement: { activeMinutes7d: number };
  coverage: {
    lessonsCompleted: number;
    lessonsTotal: number;
    flashcardsReviewed: number;
    flashcardsTotal: number;
    coveragePct: number;
  };
  mastery: {
    practiceAttemptsCount: number;
    practiceAveragePct: number | null;
    masteryPct: number | null;
  };
  needsAttention: boolean;
  attentionReason: string | null;
}

export interface GeneratedRecommendation {
  recommendationType: RecommendationType;
  reasonCode: RecommendationReasonCode;
  title: string;
  description: string;
  targetType: 'lesson' | 'subject' | 'flashcards' | 'practice' | 'exam' | 'program';
  targetId: string;
  priority: number;
  evidenceSnapshot: Record<string, unknown>;
}

export interface EngineOutput {
  algorithmVersion: string;
  engagement: EngagementMetrics;
  coverage: CoverageMetrics;
  mastery: MasteryMetrics;
  readinessScore: number | null;
  confidenceLevel: ConfidenceLevel;
  confidenceExplanation: string;
  subjects: SubjectAnalyticsResult[];
  recommendations: GeneratedRecommendation[];
}

function roundPct(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Math.round((numerator / denominator) * 100);
}

/**
 * Pure deterministic analytics & recommendation engine (Phase 1 rules-based).
 *
 * Key invariant: study duration (engagement) NEVER directly increases mastery
 * or readiness score.
 */
export function evaluateAnalyticsAndRecommendations(
  input: EngineInput,
): EngineOutput {
  const { thresholds, readinessWeights, algorithmVersion } = ANALYTICS_CONFIG;

  // 1. Engagement metrics (time is context, not mastery)
  const engagement: EngagementMetrics = {
    activeMinutesToday: input.activeMinutesToday,
    activeMinutes7d: input.activeMinutes7d,
    sessions7d: input.sessions7d,
    activeDays7d: input.activeDays7d,
    averageSessionMinutes: input.averageSessionMinutes,
    streakCount: input.streakCount,
  };

  // 2. Coverage metrics
  const lessonsCompleted = input.subjects.reduce(
    (s, x) => s + x.lessonsCompleted,
    0,
  );
  const lessonsTotal = input.subjects.reduce((s, x) => s + x.lessonsTotal, 0);
  const flashcardsReviewed = input.subjects.reduce(
    (s, x) => s + x.flashcardsReviewed,
    0,
  );
  const flashcardsTotal = input.subjects.reduce(
    (s, x) => s + x.flashcardsTotal,
    0,
  );
  const topicsStarted = input.subjects.filter(
    (s) => s.lessonsCompleted > 0 || s.flashcardsReviewed > 0,
  ).length;

  const coverage: CoverageMetrics = {
    lessonsCompleted,
    lessonsTotal,
    lessonsCoveragePct: roundPct(lessonsCompleted, lessonsTotal),
    flashcardsReviewed,
    flashcardsTotal,
    flashcardsCoveragePct: roundPct(flashcardsReviewed, flashcardsTotal),
    topicsStarted,
    topicsTotal: input.subjects.length,
  };

  // 3. Mastery metrics (strictly from practice & exam performance)
  const practiceSubjects = input.subjects.filter(
    (s) => s.practiceAttemptsCount > 0 && s.practiceBestAvgPct !== null,
  );
  const practiceAttemptsCount = input.subjects.reduce(
    (s, x) => s + x.practiceAttemptsCount,
    0,
  );
  const practiceAveragePct =
    practiceSubjects.length > 0
      ? Math.round(
          practiceSubjects.reduce(
            (s, x) => s + (x.practiceBestAvgPct ?? 0),
            0,
          ) / practiceSubjects.length,
        )
      : null;

  const examsCompleted = input.completedExams.length;
  const latestDiagnosticScorePct = input.latestDiagnosticScorePct ?? null;
  const averageExamPct =
    examsCompleted > 0
      ? Math.round(
          input.completedExams.reduce((s, e) => s + e.accuracyPct, 0) /
            examsCompleted,
        )
      : null;

  const latestExamPct =
    examsCompleted > 0 ? input.completedExams[0].accuracyPct : null;
  const previousExamPct =
    examsCompleted >= 2 ? input.completedExams[1].accuracyPct : null;
  const examTrendDeltaPct =
    latestExamPct !== null && previousExamPct !== null
      ? latestExamPct - previousExamPct
      : null;

  const mastery: MasteryMetrics = {
    practiceAttemptsCount,
    practiceAveragePct,
    examsCompleted,
    averageExamPct,
    latestExamPct,
    examTrendDeltaPct,
  };

  // 4. Confidence level & readiness estimate
  let confidenceLevel: ConfidenceLevel = 'low';
  let confidenceExplanation =
    'Limited assessment data so far. Complete a diagnostic or practice set to improve estimate reliability.';

  if (
    examsCompleted >= thresholds.minExamsForHighConfidence &&
    lessonsCompleted >= thresholds.minLessonsForHighConfidence
  ) {
    confidenceLevel = 'high';
    confidenceExplanation =
      'Estimate combines multiple completed exams, lesson coverage, and practice evidence.';
  } else if (
    examsCompleted >= thresholds.minExamsForMediumConfidence ||
    lessonsCompleted >= thresholds.minLessonsForMediumConfidence ||
    practiceAttemptsCount >= 2
  ) {
    confidenceLevel = 'medium';
    confidenceExplanation =
      'Estimate reflects initial progress and assessments. Complete more mock exams for higher confidence.';
  }

  const hasAnyLearningEvidence =
    lessonsCompleted > 0 ||
    flashcardsReviewed > 0 ||
    practiceAttemptsCount > 0 ||
    examsCompleted > 0 ||
    latestDiagnosticScorePct !== null;

  let readinessScore: number | null = null;
  if (hasAnyLearningEvidence) {
    const lessonRatio = lessonsTotal > 0 ? lessonsCompleted / lessonsTotal : 0;
    const cardRatio =
      flashcardsTotal > 0 ? flashcardsReviewed / flashcardsTotal : 0;
    // Use the Planner diagnostic until Formal Exam results are available.
    const practiceRatio =
      examsCompleted === 0 && latestDiagnosticScorePct !== null
        ? latestDiagnosticScorePct / 100
        : practiceAveragePct !== null
          ? practiceAveragePct / 100
          : lessonRatio;

    if (averageExamPct !== null) {
      const w = readinessWeights.withExams;
      readinessScore = Math.round(
        (lessonRatio * w.coverageLessons +
          cardRatio * w.coverageFlashcards +
          practiceRatio * w.masteryPractice +
          (averageExamPct / 100) * w.masteryExams) *
          100,
      );
    } else {
      const w = readinessWeights.withoutExams;
      readinessScore = Math.round(
        (lessonRatio * w.coverageLessons +
          cardRatio * w.coverageFlashcards +
          practiceRatio * w.masteryPractice) *
          100,
      );
    }
    readinessScore = Math.min(100, Math.max(0, readinessScore));
  }

  if (examsCompleted === 0 && latestDiagnosticScorePct !== null) {
    confidenceExplanation =
      'Estimate uses your latest Study Planner diagnostic until Formal Exam results are available.';
  }

  // 5. Per-subject breakdown
  const subjectResults: SubjectAnalyticsResult[] = input.subjects.map((sub) => {
    const covTotal = sub.lessonsTotal + sub.flashcardsTotal;
    const covDone = sub.lessonsCompleted + sub.flashcardsReviewed;
    const coveragePct = roundPct(covDone, covTotal);
    const masteryPct = sub.practiceBestAvgPct;

    let needsAttention = false;
    let attentionReason: string | null = null;

    if (masteryPct !== null && masteryPct < thresholds.lowAccuracyPct) {
      needsAttention = true;
      attentionReason = `Recent practice accuracy (${masteryPct}%) is below target (${thresholds.lowAccuracyPct}%).`;
    } else if (sub.lessonsTotal > 0 && coveragePct < thresholds.lowCoveragePct) {
      needsAttention = true;
      attentionReason = `Topic coverage is ${coveragePct}% (${sub.lessonsCompleted}/${sub.lessonsTotal} lessons).`;
    }

    return {
      subjectId: sub.subjectId,
      subjectCode: sub.subjectCode,
      subjectName: sub.subjectName,
      engagement: { activeMinutes7d: sub.activeMinutes7d },
      coverage: {
        lessonsCompleted: sub.lessonsCompleted,
        lessonsTotal: sub.lessonsTotal,
        flashcardsReviewed: sub.flashcardsReviewed,
        flashcardsTotal: sub.flashcardsTotal,
        coveragePct,
      },
      mastery: {
        practiceAttemptsCount: sub.practiceAttemptsCount,
        practiceAveragePct: sub.practiceBestAvgPct,
        masteryPct,
      },
      needsAttention,
      attentionReason,
    };
  });

  // 6. Rules-based recommendations
  const recommendations: GeneratedRecommendation[] = [];

  // Rule 1: Insufficient data -> diagnostic first
  if (examsCompleted === 0 && latestDiagnosticScorePct === null) {
    recommendations.push({
      recommendationType: 'diagnostic',
      reasonCode: 'DIAGNOSTIC_GAP',
      title: 'Complete a Study Planner diagnostic',
      description:
        'We do not yet have a diagnostic or Formal Exam result to estimate your subject strengths reliably. Start with a Study Planner diagnostic.',
      targetType: 'program',
      targetId: input.programId,
      priority: 100,
      evidenceSnapshot: {
        examsCompleted,
        lessonsCompleted,
        practiceAttemptsCount,
        confidenceLevel,
        latestDiagnosticScorePct,
      },
    });
  }

  // Rule 2: Declining exam performance
  if (
    examTrendDeltaPct !== null &&
    examTrendDeltaPct <= -thresholds.decliningExamDropPct
  ) {
    recommendations.push({
      recommendationType: 'mixed_exam',
      reasonCode: 'DECLINING_EXAM_PERFORMANCE',
      title: 'Review recent exam mistakes',
      description: `Your latest exam score (${latestExamPct}%) dropped by ${Math.abs(examTrendDeltaPct)} points from your previous attempt (${previousExamPct}%).`,
      targetType: 'exam',
      targetId: input.completedExams[0].id,
      priority: 95,
      evidenceSnapshot: {
        latestExamPct,
        previousExamPct,
        deltaPct: examTrendDeltaPct,
      },
    });
  }

  // Rule 3: Low recent practice accuracy by subject
  for (const sub of input.subjects) {
    if (
      sub.practiceAttemptsCount > 0 &&
      sub.practiceBestAvgPct !== null &&
      sub.practiceBestAvgPct < thresholds.lowAccuracyPct
    ) {
      recommendations.push({
        recommendationType: sub.firstIncompleteLessonId ? 'lesson' : 'practice',
        reasonCode: 'LOW_RECENT_ACCURACY',
        title: `Review ${sub.subjectCode} — strengthen weak areas`,
        description: `Your recent practice accuracy in ${sub.subjectName} is ${sub.practiceBestAvgPct}% (below ${thresholds.lowAccuracyPct}% target).`,
        targetType: sub.firstIncompleteLessonId ? 'lesson' : 'subject',
        targetId: sub.firstIncompleteLessonId ?? sub.subjectId,
        priority: 90 - Math.min(20, Math.round(sub.practiceBestAvgPct / 5)),
        evidenceSnapshot: {
          subjectCode: sub.subjectCode,
          practiceBestAvgPct: sub.practiceBestAvgPct,
          practiceAttemptsCount: sub.practiceAttemptsCount,
          thresholdPct: thresholds.lowAccuracyPct,
        },
      });
    }
  }

  // Rule 4: Low topic coverage
  const lowCoverageSubjects = input.subjects
    .filter((s) => s.lessonsTotal > 0)
    .map((s) => ({
      sub: s,
      covPct: roundPct(
        s.lessonsCompleted + s.flashcardsReviewed,
        s.lessonsTotal + s.flashcardsTotal,
      ),
    }))
    .filter((x) => x.covPct < thresholds.lowCoveragePct)
    .sort((a, b) => a.covPct - b.covPct);

  for (const item of lowCoverageSubjects.slice(0, 2)) {
    const s = item.sub;
    recommendations.push({
      recommendationType: 'lesson',
      reasonCode: 'LOW_TOPIC_COVERAGE',
      title: s.firstIncompleteLessonTitle
        ? `Continue ${s.subjectCode}: ${s.firstIncompleteLessonTitle}`
        : `Build coverage in ${s.subjectCode}`,
      description: `${s.subjectName} is at ${item.covPct}% coverage (${s.lessonsCompleted}/${s.lessonsTotal} lessons completed).`,
      targetType: s.firstIncompleteLessonId ? 'lesson' : 'subject',
      targetId: s.firstIncompleteLessonId ?? s.subjectId,
      priority: 75 - Math.min(15, Math.round(item.covPct / 3)),
      evidenceSnapshot: {
        subjectCode: s.subjectCode,
        coveragePct: item.covPct,
        lessonsCompleted: s.lessonsCompleted,
        lessonsTotal: s.lessonsTotal,
      },
    });
  }

  // Rule 5: Topic not reviewed recently (has cards, none reviewed yet)
  const unreviewedFlashcardSubject = input.subjects.find(
    (s) => s.flashcardsTotal > 0 && s.flashcardsReviewed === 0,
  );
  if (unreviewedFlashcardSubject) {
    recommendations.push({
      recommendationType: 'flashcards',
      reasonCode: 'TOPIC_NOT_REVIEWED',
      title: `Review ${unreviewedFlashcardSubject.subjectCode} flashcards`,
      description: `You have ${unreviewedFlashcardSubject.flashcardsTotal} flashcards waiting in ${unreviewedFlashcardSubject.subjectName} to reinforce retention.`,
      targetType: 'flashcards',
      targetId: unreviewedFlashcardSubject.subjectId,
      priority: 65,
      evidenceSnapshot: {
        subjectCode: unreviewedFlashcardSubject.subjectCode,
        flashcardsTotal: unreviewedFlashcardSubject.flashcardsTotal,
        flashcardsReviewed: unreviewedFlashcardSubject.flashcardsReviewed,
      },
    });
  }

  // Rule 6: Inconsistent study cadence
  if (
    input.activeDays7d < thresholds.inconsistentActiveDays7d &&
    input.streakCount < 2
  ) {
    recommendations.push({
      recommendationType: 'practice',
      reasonCode: 'INCONSISTENT_STUDY',
      title: 'Rebuild a consistent daily study rhythm',
      description: `You were active on ${input.activeDays7d} of the last 7 days. Even a focused 20-minute session today helps retain concepts.`,
      targetType: 'program',
      targetId: input.programId,
      priority: 55,
      evidenceSnapshot: {
        activeDays7d: input.activeDays7d,
        activeMinutes7d: input.activeMinutes7d,
        streakCount: input.streakCount,
      },
    });
  }

  // Rule 7: Ready for mixed practice
  if (
    readinessScore !== null &&
    readinessScore >= thresholds.highMasteryPct &&
    examsCompleted >= 1
  ) {
    recommendations.push({
      recommendationType: 'mixed_exam',
      reasonCode: 'READY_FOR_MIXED_PRACTICE',
      title: 'Challenge yourself with a full mock board',
      description: `Your readiness estimate is ${readinessScore}% with ${examsCompleted} completed exam(s). Try a timed mixed mock exam to test pacing.`,
      targetType: 'program',
      targetId: input.programId,
      priority: 60,
      evidenceSnapshot: {
        readinessScore,
        examsCompleted,
        averageExamPct,
      },
    });
  }

  // Sort by priority desc, cap count
  recommendations.sort((a, b) => b.priority - a.priority);
  const capped = recommendations.slice(0, thresholds.maxActiveRecommendations);

  return {
    algorithmVersion,
    engagement,
    coverage,
    mastery,
    readinessScore,
    confidenceLevel,
    confidenceExplanation,
    subjects: subjectResults,
    recommendations: capped,
  };
}
