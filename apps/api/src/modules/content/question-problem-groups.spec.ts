import { describe, expect, it } from 'vitest';
import { groupQuestionRowsByProblem } from './question-problem-groups.js';

describe('groupQuestionRowsByProblem', () => {
  it('keeps grouped questions together, ordered, and scoped to their source lesson', () => {
    const rows = [
      {
        id: 'q2',
        sourceLessonId: 'lesson-1',
        groupKey: 'set-a',
        groupOrder: 2,
      },
      {
        id: 'q1',
        sourceLessonId: 'lesson-1',
        groupKey: 'set-a',
        groupOrder: 1,
      },
      {
        id: 'q3',
        sourceLessonId: 'lesson-2',
        groupKey: 'set-a',
        groupOrder: 1,
      },
      {
        id: 'q4',
        sourceLessonId: 'lesson-1',
        groupKey: null,
        groupOrder: null,
      },
    ];

    expect(
      groupQuestionRowsByProblem(rows).map((unit) => unit.map((q) => q.id)),
    ).toEqual([['q1', 'q2'], ['q3'], ['q4']]);
  });
});
