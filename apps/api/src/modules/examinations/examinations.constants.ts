export const EXAM_TYPES = [
  'other',
  'mock_board',
  'evaluation',
  'readiness_check',
] as const;
export type ExamType = (typeof EXAM_TYPES)[number];
