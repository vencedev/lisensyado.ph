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
  it('only includes lesson materials when the lesson is unlocked', async () => {
    const material = {
      id: 'm1',
      title: 'Free reference',
      type: 'pdf' as const,
      url: 'https://storage.test/free.pdf',
      contentType: 'application/pdf',
    };
    const contentService = {
      listProgramLessons: vi.fn().mockResolvedValue([
        {
          id: 'free-lesson',
          subjectCode: 'CE',
          title: 'Free lesson',
          summary: 'Preview',
          bodyMarkdown: 'Free content',
          isFreePreview: true,
        },
        {
          id: 'paid-lesson',
          subjectCode: 'CE',
          title: 'Paid lesson',
          summary: 'Subscription',
          bodyMarkdown: 'Paid content',
          isFreePreview: false,
        },
      ]),
      listProgramQuestions: vi.fn().mockResolvedValue([]),
      listProgramFlashcards: vi.fn().mockResolvedValue([]),
      listLessonMaterials: vi
        .fn()
        .mockResolvedValue(new Map([['free-lesson', [material]]])),
    };
    const db = {
      select: () => ({
        from: () => ({ where: async () => [] }),
      }),
    };
    const paymentsService = {
      hasActiveEntitlement: vi.fn().mockResolvedValue(false),
    };
    const service = new LearningService(
      db as never,
      contentService as never,
      paymentsService as never,
    );

    const overview = await service.getProgramOverview('u1', 'p1');

    expect(contentService.listLessonMaterials).toHaveBeenCalledWith([
      'free-lesson',
    ]);
    expect(overview.lessons[0]?.materials).toEqual([material]);
    expect(overview.lessons[1]).toMatchObject({
      bodyMarkdown: null,
      locked: true,
      materials: [],
    });
  });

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
      computeStreak(
        ['2026-12-08', '2026-12-07', '2026-12-05'],
        '2026-12-08',
        '2026-12-07',
      ),
    ).toEqual({ streakCount: 2, checkedInToday: true });

    expect(
      computeStreak(['2026-12-07', '2026-12-06'], '2026-12-08', '2026-12-07'),
    ).toEqual({ streakCount: 2, checkedInToday: false });

    expect(computeStreak(['2026-12-05'], '2026-12-08', '2026-12-07')).toEqual({
      streakCount: 0,
      checkedInToday: false,
    });
  });
});
