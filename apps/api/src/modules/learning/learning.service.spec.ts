import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { gradeAnswer } from '../content/grading.js';
import { computeStreak, LearningService } from './learning.service.js';

describe('gradeAnswer', () => {
  it('grades MCQ and numerical answers with tolerance', () => {
    expect(gradeAnswer('mcq', 'B', ' B ')).toBe(true);
    expect(gradeAnswer('mcq', 'B', 'A')).toBe(false);
    expect(gradeAnswer('numerical', '36.87', '36.874')).toBe(true);
    expect(gradeAnswer('numerical', '36.87', '37.00')).toBe(false);
    expect(gradeAnswer('numerical', '36.87', 'not-a-number')).toBe(false);
  });
});

describe('LearningService', () => {
  it('rejects missing or locked practice questions', async () => {
    const contentService = {
      findQuestionAnswerKey: vi
        .fn()
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          id: 'q2',
          programId: 'p1',
          type: 'mcq',
          answerKey: 'A',
          explanation: 'Because',
          isFreePreview: false,
        }),
    };
    const paymentsService = {
      hasActiveEntitlement: vi.fn().mockResolvedValue(false),
    };
    const service = new LearningService(
      {} as never,
      contentService as never,
      paymentsService as never,
    );

    await expect(
      service.checkPracticeAnswer('u1', 'q1', 'A'),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.checkPracticeAnswer('u1', 'q2', 'A'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('computeStreak', () => {
  it('counts consecutive days from today or yesterday', () => {
    expect(
      computeStreak(['2026-12-08', '2026-12-07', '2026-12-05'], '2026-12-08', '2026-12-07'),
    ).toEqual({ streakCount: 2, checkedInToday: true });

    expect(
      computeStreak(['2026-12-07', '2026-12-06'], '2026-12-08', '2026-12-07'),
    ).toEqual({ streakCount: 2, checkedInToday: false });

    expect(
      computeStreak(['2026-12-05'], '2026-12-08', '2026-12-07'),
    ).toEqual({ streakCount: 0, checkedInToday: false });
  });
});
