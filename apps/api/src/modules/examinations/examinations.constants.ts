export const EXAM_TYPES = ['other', 'mock_board', 'evaluation'] as const;
export type ExamType = (typeof EXAM_TYPES)[number];
