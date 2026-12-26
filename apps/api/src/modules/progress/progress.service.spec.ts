import { describe, expect, it } from 'vitest';
import {
  ProgressService,
  computeProgramProgress,
  computeSeasonReadiness,
  getRootTopicCodes,
  rankLeaderboard,
} from './progress.service.js';

describe('getRootTopicCodes', () => {
  it('returns only parent Topic codes from a recursive tree', () => {
    const topicTree = [
      {
        code: 'MSTE',
        children: [
          {
            code: 'MSTE-ALG',
            children: [{ code: 'MSTE-ALG-1', children: [] }],
          },
        ],
      },
      { code: 'HGE', children: [] },
    ];

    expect(getRootTopicCodes(topicTree)).toEqual(['MSTE', 'HGE']);
  });
});

describe('computeSeasonReadiness', () => {
  it('uses the existing readiness weights with a season exam average', () => {
    expect(
      computeSeasonReadiness({
        lessonsCompleted: 5,
        lessonsTotal: 10,
        flashcardsReviewed: 5,
        flashcardsTotal: 10,
        averageExamPct: 80,
      }),
    ).toBe(61);
  });

  it('uses lesson and flashcard weights when there are no season exam scores', () => {
    expect(
      computeSeasonReadiness({
        lessonsCompleted: 5,
        lessonsTotal: 10,
        flashcardsReviewed: 5,
        flashcardsTotal: 10,
        averageExamPct: null,
      }),
    ).toBe(50);
  });
});

describe('rankLeaderboard', () => {
  it('uses dense ranks for ties and includes the current user outside the limit', () => {
    expect(
      rankLeaderboard(
        [
          {
            userId: 'a',
            displayName: 'Alex',
            avatarUrl: 'https://images.test/alex.png',
            value: 100,
          },
          { userId: 'b', displayName: 'Bea', avatarUrl: null, value: 100 },
          { userId: 'self', displayName: 'Casey', avatarUrl: null, value: 80 },
        ],
        'self',
        2,
      ),
    ).toEqual([
      {
        rank: 1,
        displayName: 'Alex',
        avatarUrl: 'https://images.test/alex.png',
        value: 100,
        isCurrentUser: false,
      },
      {
        rank: 1,
        displayName: 'Bea',
        avatarUrl: null,
        value: 100,
        isCurrentUser: false,
      },
      {
        rank: 2,
        displayName: 'Casey',
        avatarUrl: null,
        value: 80,
        isCurrentUser: true,
      },
    ]);
  });
});

describe('computeProgramProgress', () => {
  it('computes subject mastery, exam average, and readiness score', () => {
    const result = computeProgramProgress({
      program: {
        id: 'prog-ce',
        code: 'CE',
        name: 'Civil Engineering',
        subjects: [
          { code: 'MSTE', name: 'Math & Surveying' },
          { code: 'HGE', name: 'Hydraulics & Geotech' },
        ],
      },
      streak: { streakCount: 4, checkedInToday: true },
      lessons: [
        { subjectCode: 'MSTE', completed: true },
        { subjectCode: 'MSTE', completed: false },
        { subjectCode: 'HGE', completed: true },
      ],
      flashcards: [
        { subjectCode: 'MSTE', lastRating: 'good' },
        { subjectCode: 'HGE', lastRating: null },
      ],
      attempts: [
        {
          id: 'att-1',
          examId: 'ex-1',
          examTitle: 'Diagnostic',
          status: 'submitted',
          score: 8,
          totalItems: 10,
          submittedAt: '2026-12-08T10:00:00.000Z',
        },
        {
          id: 'att-2',
          examId: 'ex-2',
          examTitle: 'Ongoing',
          status: 'in_progress',
          score: null,
          totalItems: 10,
          submittedAt: null,
        },
      ],
    });

    expect(result.lessonsCompleted).toBe(2);
    expect(result.lessonsTotal).toBe(3);
    expect(result.flashcardsReviewed).toBe(1);
    expect(result.examsCompleted).toBe(1);
    expect(result.averageExamPct).toBe(80);
    expect(result.subjects).toEqual([
      {
        subjectCode: 'MSTE',
        subjectName: 'Math & Surveying',
        lessonsCompleted: 1,
        lessonsTotal: 2,
        flashcardsReviewed: 1,
        flashcardsTotal: 1,
        masteryPct: 67,
      },
      {
        subjectCode: 'HGE',
        subjectName: 'Hydraulics & Geotech',
        lessonsCompleted: 1,
        lessonsTotal: 1,
        flashcardsReviewed: 0,
        flashcardsTotal: 1,
        masteryPct: 50,
      },
    ]);
    expect(result.overallReadinessPct).toBe(67);
  });

  it('handles zero completed exams without dividing by zero', () => {
    const result = computeProgramProgress({
      program: {
        id: 'prog-ce',
        code: 'CE',
        name: 'Civil Engineering',
        subjects: [{ code: 'SEC', name: 'Structural' }],
      },
      streak: { streakCount: 0, checkedInToday: false },
      lessons: [{ subjectCode: 'SEC', completed: true }],
      flashcards: [],
      attempts: [],
    });

    expect(result.averageExamPct).toBeNull();
    expect(result.examsCompleted).toBe(0);
    expect(result.overallReadinessPct).toBe(60);
  });
});

describe('personal season XP', () => {
  function setup(
    registered = true,
    active = true,
    custom = false,
    questionOfDayCorrect = true,
    questionOfDayFirstTry = true,
  ) {
    const db = {
      select: (fields: Record<string, unknown>) => ({
        from: () => ({
          where: () => ({
            limit: () =>
              'perCorrect' in fields
                ? custom
                  ? [{
                      lesson: 71,
                      flashcard: 0,
                      checkin: 1,
                      perCorrect: 5,
                      questionOfDay: 8,
                    }]
                  : []
                : active
                  ? [{ id: 'season', startsAt: new Date(Date.now() - 1000) }]
                  : [],
          }),
        }),
      }),
    };
    const courses = {
      findActiveProgram: () => ({}),
      isRegistered: () => registered,
      listRegisteredUserIds: () => ['me'],
    };
    const learning = {
      getProgramSeasonActivity: () => ({
        lessonTotal: 4,
        flashcardTotal: 4,
        users: [
          {
            userId: 'me',
            lessonsCompleted: 2,
            lessonsPerfected: 1,
            lessonsCompletedOnly: 1,
            flashcardsReviewed: 2,
            checkinDays: 2,
            questionOfDayCount: 1,
          },
        ],
      }),
      getPersonalSeasonActivity: () => ({
        lessonIds: ['lesson'],
        completedOnlyIds: ['partial'],
        flashcardIds: ['a', 'b'],
        checkinDays: 2,
        checkedToday: true,
        questionOfDayCount: 1,
      }),
      checkQuestionOfTheDay: () => ({
        correct: questionOfDayCorrect,
        correctAnswer: 'A',
        explanation: 'Because',
        firstTry: questionOfDayFirstTry,
        answeredAt: new Date(),
      }),
    };
    const exams = {
      getLeaderboardExamStats: () => ({
        users: [
          {
            userId: 'me',
            examXp: 140,
            bestCorrectByExam: new Map([['mock', 8]]),
          },
        ],
      }),
      listExamClassifications: () => [
        { id: 'mock', examType: 'mock_board', isPublished: true, xpAward: 100 },
        {
          id: 'evaluation',
          examType: 'evaluation',
          isPublished: true,
          xpAward: 0,
        },
        { id: 'other', examType: 'other', isPublished: true, xpAward: 100 },
        {
          id: 'draft',
          examType: 'evaluation',
          isPublished: false,
          xpAward: 50,
        },
      ],
    };
    return new ProgressService(
      db as never,
      courses as never,
      learning as never,
      exams as never,
      {
        listLeaderboardProfiles: () => [
          { id: 'me', displayName: 'Student', avatarUrl: null },
        ],
      } as never,
    );
  }

  it('combines activity with the verified exam best and exposes published rewards only', async () => {
    await expect(setup().getSeasonXp('me', 'program')).resolves.toMatchObject({
      total: 215,
      checkedToday: true,
      lesson: 20,
      flashcard: 5,
      checkin: 15,
      perCorrect: 5,
      exams: [
        { examId: 'mock', earned: 140, award: 100 },
        { examId: 'evaluation', earned: null, award: 0 },
      ],
    });
  });

  it('applies program rewards including disabled flashcard XP', async () => {
    await expect(
      setup(true, true, true).getSeasonXp('me', 'program'),
    ).resolves.toMatchObject({ total: 256.5, lesson: 71, flashcard: 0 });
  });

  it('keeps the board and profile aligned with a fractional completion award', async () => {
    const service = setup(true, true, true);
    const profile = await service.getSeasonXp('me', 'program');
    const board = await service.getProgramLeaderboards('me', 'program');
    expect(board.personalSummary?.xpValue).toBe(profile.total);
    expect(board.xp[0].value).toBe(256.5);
  });

  it('awards the configured Question of the Day XP only for a correct first try in a season', async () => {
    await expect(
      setup().checkQuestionOfTheDay('me', 'program', 'q1', 'A'),
    ).resolves.toMatchObject({ correct: true, firstTry: true, xpAwarded: 5 });
    await expect(
      setup(true, true, false, true, false).checkQuestionOfTheDay(
        'me',
        'program',
        'q1',
        'A',
      ),
    ).resolves.toMatchObject({
      correct: true,
      firstTry: false,
      xpAwarded: 0,
    });
    await expect(
      setup(true, true, false, false).checkQuestionOfTheDay(
        'me',
        'program',
        'q1',
        'A',
      ),
    ).resolves.toMatchObject({
      correct: false,
      firstTry: true,
      xpAwarded: 0,
    });
    await expect(
      setup(true, false).checkQuestionOfTheDay('me', 'program', 'q1', 'A'),
    ).resolves.toMatchObject({ xpAwarded: 0 });
  });

  it('requires registration', async () => {
    await expect(setup(false).getSeasonXp('me', 'program')).rejects.toThrow(
      'registration required',
    );
  });

  it('does not promise rewards outside a season', async () => {
    await expect(
      setup(true, false).getSeasonXp('me', 'program'),
    ).resolves.toMatchObject({
      seasonId: null,
      total: 0,
      exams: [],
    });
  });
});
