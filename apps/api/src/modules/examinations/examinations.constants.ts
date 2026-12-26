export const EXAM_TYPES = [
  'other',
  'mock_board',
  'evaluation',
  'readiness_check',
] as const;
export type ExamType = (typeof EXAM_TYPES)[number];

export const DEFAULT_EXAM_XP_AWARD = 50;
export const EXAM_XP_PER_CORRECT_ANSWER = 5;
