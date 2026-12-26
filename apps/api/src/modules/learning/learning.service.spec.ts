import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { lessonPracticeProgress } from '../../db/schema.js';
import { gradeAnswer } from '../content/grading.js';
import {
  computeStreak,
  LearningService,
  selectLessonPracticeQuestions,
  groupLessonCredits,
} from './learning.service.js';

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
  it('counts a completed and subsequently perfected lesson only at full value', () => {
    const row = (id: string) => ({ userId: 'a', id });
    const credits = groupLessonCredits(['a', 'b'],
      [row('both'), row('perfect'), row('both')],
      [row('both'), row('only'), {userId: 'b', id: 'both'}]);
    expect(credits.get('a')).toEqual({
      mastered: new Set(['both','perfect']), completedOnly: new Set(['only']), completed: 2,
    });
    expect(credits.get('b')?.completedOnly).toEqual(new Set(['both']));
  });

  it('accepts up to three problem groups while keeping every grouped question together', () => {
    const availableQuestions = [
      { id: 'q1', sourceLessonId: 'lesson-1', groupKey: null },
      { id: 'q2', sourceLessonId: 'lesson-1', groupKey: 'set-a' },
      { id: 'q3', sourceLessonId: 'lesson-1', groupKey: 'set-a' },
      { id: 'q4', sourceLessonId: 'lesson-1', groupKey: null },
      { id: 'q5', sourceLessonId: 'lesson-1', groupKey: null },
    ];

    expect(
      selectLessonPracticeQuestions(availableQuestions, [
        { questionId: 'q1', answer: 'A' },
        { questionId: 'q2', answer: 'B' },
        { questionId: 'q3', answer: 'C' },
        { questionId: 'q4', answer: 'D' },
      ]).map((question) => question.id),
    ).toEqual(['q1', 'q2', 'q3', 'q4']);
  });

  it('rejects a shortened mastery check even if every submitted answer is valid', () => {
    const questions = ['a','b','c'].map(id => ({ id, sourceLessonId: 'lesson', groupKey: null }));
    expect(() => selectLessonPracticeQuestions(questions, [
      { questionId: 'a', answer: 'A' },
    ])).toThrow('full Lesson Mastery Check');
  });

  it('rejects more than three problems, partial groups, and unavailable question ids', () => {
    const availableQuestions = [
      { id: 'q1', sourceLessonId: 'lesson-1', groupKey: null },
      { id: 'q2', sourceLessonId: 'lesson-1', groupKey: 'set-a' },
      { id: 'q3', sourceLessonId: 'lesson-1', groupKey: 'set-a' },
      { id: 'q4', sourceLessonId: 'lesson-1', groupKey: null },
      { id: 'q5', sourceLessonId: 'lesson-1', groupKey: null },
    ];

    expect(() =>
      selectLessonPracticeQuestions(availableQuestions, [
        { questionId: 'q1', answer: 'A' },
        { questionId: 'q2', answer: 'B' },
        { questionId: 'q3', answer: 'C' },
        { questionId: 'q4', answer: 'D' },
        { questionId: 'q5', answer: 'E' },
      ]),
    ).toThrow(BadRequestException);
    expect(() =>
      selectLessonPracticeQuestions(availableQuestions, [
        { questionId: 'q2', answer: 'B' },
      ]),
    ).toThrow(BadRequestException);
    expect(() =>
      selectLessonPracticeQuestions(availableQuestions, [
        { questionId: 'unknown', answer: 'A' },
      ]),
    ).toThrow(BadRequestException);
    expect(() =>
      selectLessonPracticeQuestions(availableQuestions, [
        { questionId: 'q1', answer: ' ' },
      ]),
    ).toThrow(BadRequestException);
    expect(() =>
      selectLessonPracticeQuestions(availableQuestions, [
        { questionId: 'q1', answer: 'A' },
        { questionId: 'q1', answer: 'B' },
      ]),
    ).toThrow(BadRequestException);
  });

  it('stores a private lesson annotation for the authenticated Reviewee', async () => {
    const returning = vi.fn().mockResolvedValue([
      {
        id: 'a1',
        userId: 'u1',
        lessonId: 'l1',
        kind: 'highlight',
        blockId: 'block-1',
        startOffset: 2,
        endOffset: 8,
        selectedText: 'beam',
        markdown: null,
        color: 'yellow',
        unavailable: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);
    const db = {
      insert: vi.fn(() => ({ values: vi.fn(() => ({ returning })) })),
    };
    const contentService = {
      findAccessibleLesson: vi
        .fn()
        .mockResolvedValue({ id: 'l1', unlocked: true }),
    };
    const service = new LearningService(
      db as never,
      contentService as never,
      {} as never,
      {} as never,
    );

    const annotation = await service.createAnnotation('u1', 'l1', {
      kind: 'highlight',
      blockId: 'block-1',
      startOffset: 2,
      endOffset: 8,
      selectedText: 'beam',
      color: 'yellow',
    });

    expect(annotation).toMatchObject({
      id: 'a1',
      lessonId: 'l1',
      kind: 'highlight',
      selectedText: 'beam',
    });
  });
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
          subjectId: 'subject-1',
          subjectCode: 'CE',
          title: 'Free lesson',
          summary: 'Preview',
          bodyMarkdown: 'Free content',
          isFreePreview: true,
          estimatedMinutes: 35,
        },
        {
          id: 'paid-lesson',
          subjectId: 'subject-1',
          subjectCode: 'CE',
          title: 'Paid lesson',
          summary: 'Subscription',
          bodyMarkdown: 'Paid content',
          isFreePreview: false,
          estimatedMinutes: 45,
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
        from: (table: unknown) => ({
          where: () =>
            Object.assign(
              Promise.resolve(
                table === lessonPracticeProgress
                  ? [
                      {
                        lessonId: 'free-lesson',
                        attemptsCount: 1,
                        bestPercentage: 50,
                        perfected: false,
                        totalQuestions: 2,
                      },
                    ]
                  : [],
              ),
              { orderBy: () => ({ limit: async () => [] }) },
            ),
        }),
      }),
    };
    const paymentsService = {
      hasActiveEntitlement: vi.fn().mockResolvedValue(false),
    };
    const coursesService = {
      listProgramTopicTree: vi.fn().mockResolvedValue([
        {
          id: 'subject-1',
          parentId: null,
          code: 'CE',
          name: 'Civil Engineering',
          description: '',
          sortOrder: 0,
          children: [],
        },
      ]),
    };
    const service = new LearningService(
      db as never,
      contentService as never,
      coursesService as never,
      paymentsService as never,
    );

    const overview = await service.getProgramOverview('u1', 'p1');

    expect(contentService.listLessonMaterials).toHaveBeenCalledWith([
      'free-lesson',
    ]);
    expect(overview.lessons[0]?.materials).toEqual([material]);
    expect(overview.lessons[0]?.subjectId).toBe('subject-1');
    expect(overview.lessons[0]?.estimatedMinutes).toBe(35);
    expect(overview.lessons[0]?.practiceAnsweredQuestionCount).toBe(2);
    expect(overview.topics).toMatchObject([{ id: 'subject-1', children: [] }]);
    expect(overview.lessons[1]).toMatchObject({
      bodyMarkdown: null,
      estimatedMinutes: 45,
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
      {} as never,
      paymentsService as never,
    );

    await expect(
      service.checkPracticeAnswer('u1', 'q1', 'A'),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.checkPracticeAnswer('u1', 'q2', 'A'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('awards first-try status only to the first daily answer', async () => {
    const returning = vi
      .fn()
      .mockResolvedValueOnce([{ id: 'attempt-1' }])
      .mockResolvedValueOnce([]);
    const db = {
      insert: () => ({
        values: () => ({
          onConflictDoNothing: () => ({
            returning,
          }),
        }),
      }),
    };
    const contentService = {
      listProgramQuestions: vi.fn().mockResolvedValue([
        { id: 'q1', isFreePreview: true },
      ]),
      findQuestionAnswerKey: vi.fn().mockResolvedValue({
        id: 'q1',
        programId: 'p1',
        type: 'mcq',
        answerKey: 'A',
        explanation: 'Because',
        isFreePreview: true,
      }),
    };
    const coursesService = {
      isRegistered: vi.fn().mockResolvedValue(true),
    };
    const paymentsService = {
      hasActiveEntitlement: vi.fn().mockResolvedValue(true),
    };
    const service = new LearningService(
      db as never,
      contentService as never,
      coursesService as never,
      paymentsService as never,
    );

    await expect(
      service.checkQuestionOfTheDay('u1', 'p1', 'q1', 'A'),
    ).resolves.toMatchObject({ correct: true, firstTry: true });
    await expect(
      service.checkQuestionOfTheDay('u1', 'p1', 'q1', 'A'),
    ).resolves.toMatchObject({ correct: true, firstTry: false });
  });

  it("rejects a question that is not assigned as today's Question of the Day", async () => {
    const contentService = {
      listProgramQuestions: vi.fn().mockResolvedValue([
        { id: 'today', isFreePreview: true },
      ]),
    };
    const service = new LearningService(
      {} as never,
      contentService as never,
      { isRegistered: vi.fn().mockResolvedValue(true) } as never,
      { hasActiveEntitlement: vi.fn().mockResolvedValue(true) } as never,
    );

    await expect(
      service.checkQuestionOfTheDay('u1', 'p1', 'other', 'A'),
    ).rejects.toThrow("not today's Question of the Day");
  });

  it('excludes unactivated lesson-imported flashcards from program overview until activated', async () => {
    let selectCount = 0;
    const db = {
      select: () => ({
        from: () => ({
          where: () => {
            selectCount += 1;
            // 1: lessonCompletions, 2: flashcardReviews, 3: userActivatedFlashcards
            const rows =
              selectCount === 3 ? [{ flashcardId: 'fc-imported-active' }] : [];
            return Object.assign(Promise.resolve(rows), {
              orderBy: () => ({ limit: async () => [] }),
            });
          },
        }),
      }),
    };
    const contentService = {
      listProgramTopicTree: vi.fn().mockResolvedValue([]),
      listProgramLessons: vi.fn().mockResolvedValue([]),
      listProgramQuestions: vi.fn().mockResolvedValue([]),
      listProgramFlashcards: vi.fn().mockResolvedValue([
        {
          id: 'fc-manual',
          subjectId: 'subject-1',
          subjectCode: 'CE',
          front: 'Manual card',
          back: 'Always visible',
          isFreePreview: true,
          sourceLessonId: null,
        },
        {
          id: 'fc-imported-inactive',
          subjectId: 'subject-2',
          subjectCode: 'CE',
          front: 'Imported inactive',
          back: 'Hidden until activated',
          isFreePreview: true,
          sourceLessonId: 'lesson-1',
        },
        {
          id: 'fc-imported-active',
          subjectId: 'subject-2',
          subjectCode: 'CE',
          front: 'Imported active',
          back: 'Visible after activation',
          isFreePreview: true,
          sourceLessonId: 'lesson-1',
        },
      ]),
      listLessonMaterials: vi.fn().mockResolvedValue(new Map()),
    };
    const coursesService = {
      listProgramTopicTree: vi.fn().mockResolvedValue([]),
    };
    const paymentsService = {
      hasActiveEntitlement: vi.fn().mockResolvedValue(false),
    };
    const service = new LearningService(
      db as never,
      contentService as never,
      coursesService as never,
      paymentsService as never,
    );

    const overview = await service.getProgramOverview('u1', 'p1');
    expect(overview.flashcards.map((c) => c.id)).toEqual([
      'fc-manual',
      'fc-imported-active',
    ]);
    expect(overview.flashcards[1]?.subjectId).toBe('subject-2');
    expect(overview.flashcards[1]?.sourceLessonId).toBe('lesson-1');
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
