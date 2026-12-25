export const ANALYTICS_CONFIG = {
  algorithmVersion: 'v2',

  /** Weights for overall readiness estimate (study time is intentionally excluded). */
  readinessWeights: {
    withExams: {
      coverageLessons: 0.25,
      coverageFlashcards: 0.15,
      masteryPractice: 0.25,
      masteryExams: 0.35,
    },
    withoutExams: {
      coverageLessons: 0.4,
      coverageFlashcards: 0.25,
      masteryPractice: 0.35,
    },
  },

  /** Minimum evidence thresholds before confident recommendations or high confidence. */
  thresholds: {
    minExamsForMediumConfidence: 1,
    minExamsForHighConfidence: 3,
    minLessonsForMediumConfidence: 2,
    minLessonsForHighConfidence: 5,
    lowAccuracyPct: 65,
    lowCoveragePct: 40,
    highMasteryPct: 80,
    decliningExamDropPct: 10,
    inconsistentActiveDays7d: 2,
    staleReviewDays: 7,
    maxActiveRecommendations: 6,
    recommendationTtlDays: 7,
  },
} as const;

export const RECOMMENDATION_REASON_CODES = [
  'DIAGNOSTIC_GAP',
  'LOW_RECENT_ACCURACY',
  'TOPIC_NOT_REVIEWED',
  'LOW_TOPIC_COVERAGE',
  'DECLINING_EXAM_PERFORMANCE',
  'INCONSISTENT_STUDY',
  'READY_FOR_MIXED_PRACTICE',
] as const;

export type RecommendationReasonCode =
  (typeof RECOMMENDATION_REASON_CODES)[number];
