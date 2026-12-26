import { ConflictException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  aggregateProgramSeasonExamStats,
  classifyDiagnosticBand,
  computeBestExamXpByUser,
  EXAM_GRACE_MS,
  ExaminationsService,
  scoreAttemptItems,
} from './examinations.service.js';

describe('aggregateProgramSeasonExamStats', () => {
  it('counts all submitted attempts and averages available score percentages', () => {
    const result = aggregateProgramSeasonExamStats([
      { userId: 'reviewee-1', score: 8, totalItems: 10 },
      { userId: 'reviewee-1', score: 2, totalItems: 3 },
      { userId: 'reviewee-2', score: null, totalItems: 0 },
    ]);

    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({
      userId: 'reviewee-1',
      completedAttempts: 2,
    });
    expect(result[0].averageExamPct).toBeCloseTo(73.3333333333, 8);
    expect(result[1]).toEqual({
      userId: 'reviewee-2',
      completedAttempts: 1,
      averageExamPct: null,
    });
  });
});

describe('computeBestExamXpByUser', () => {
  it('awards each eligible exam once using its best result and configured XP', () => {
    expect(
      computeBestExamXpByUser([
        { userId: 'reviewee-1', examId: 'exam-1', xpAward: 100, correct: 6 },
        { userId: 'reviewee-1', examId: 'exam-1', xpAward: 100, correct: 8 },
        { userId: 'reviewee-1', examId: 'exam-1', xpAward: 100, correct: 7 },
        { userId: 'reviewee-1', examId: 'exam-2', xpAward: 25, correct: 3 },
        { userId: 'reviewee-2', examId: 'exam-1', xpAward: 100, correct: 2 },
      ]),
    ).toEqual(
      new Map([
        ['reviewee-1', 180],
        ['reviewee-2', 110],
      ]),
    );
  });
});

describe('scoreAttemptItems', () => {
  it('scores 1 point per item with no negative marking and computes per-subject breakdown', () => {
    const result = scoreAttemptItems([
      {
        id: '1',
        subjectCode: 'MSTE',
        type: 'mcq',
        answerKeySnapshot: 'B',
        selectedAnswer: 'B',
      },
      {
        id: '2',
        subjectCode: 'MSTE',
        type: 'numerical',
        answerKeySnapshot: '36.87',
        selectedAnswer: '36.871',
      },
      {
        id: '3',
        subjectCode: 'HGE',
        type: 'mcq',
        answerKeySnapshot: 'A',
        selectedAnswer: null,
      },
    ]);

    expect(result.score).toBe(2);
    expect(result.subjectBreakdown).toEqual([
      { subjectCode: 'MSTE', correct: 2, total: 2 },
      { subjectCode: 'HGE', correct: 0, total: 1 },
    ]);
  });
});

describe('ExaminationsService', () => {
  it('returns configured exam XP from the best submitted attempt', async () => {
    const attempts = [
      {
        userId: 'reviewee-1',
        examId: 'exam-1',
        score: 6,
        totalItems: 10,
        xpAward: 100,
        startedAt: new Date('2026-01-01T00:00:00.000Z'),
        submittedAt: new Date('2026-01-01T00:10:00.000Z'),
        subjectBreakdownJson: null,
      },
      {
        userId: 'reviewee-1',
        examId: 'exam-1',
        score: 8,
        totalItems: 10,
        xpAward: 100,
        startedAt: new Date('2026-01-02T00:00:00.000Z'),
        submittedAt: new Date('2026-01-02T00:10:00.000Z'),
        subjectBreakdownJson: null,
      },
    ];
    const fakeDb = {
      select: () => ({
        from: () => ({
          innerJoin: () => ({
            where: () => ({
              orderBy: () => Promise.resolve(attempts),
            }),
          }),
        }),
      }),
    };
    const service = new ExaminationsService(
      fakeDb as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.getLeaderboardExamStats('program-1', ['reviewee-1'], new Date()),
    ).resolves.toMatchObject({
      users: [
        {
          userId: 'reviewee-1',
          uniqueExamsCompleted: 1,
          bestExamCorrectAnswers: 8,
          examXp: 140,
        },
      ],
    });
    await expect(service.getLeaderboardExamStats('program-1', ['reviewee-1'], new Date(), {perCorrect: 3})).resolves.toMatchObject({users: [{examXp: 124}]});
  });

  it('rejects saving an answer after the attempt is already finalized', async () => {
    const fakeDb = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: () =>
              Promise.resolve([
                {
                  id: 'a1',
                  userId: 'u1',
                  status: 'submitted',
                  expiresAt: new Date(Date.now() + EXAM_GRACE_MS),
                },
              ]),
          }),
        }),
      }),
    };
    const service = new ExaminationsService(
      fakeDb as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.saveAnswer('u1', 'a1', 'q1', 'A'),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('classifyDiagnosticBand', () => {
  it('returns not_enough_data when sample is below minimum', () => {
    expect(classifyDiagnosticBand(2, 2)).toBe('not_enough_data');
    expect(classifyDiagnosticBand(0, 0)).toBe('not_enough_data');
  });

  it('classifies provisional bands at 60% and 80% thresholds', () => {
    expect(classifyDiagnosticBand(2, 5)).toBe('needs_review');
    expect(classifyDiagnosticBand(3, 5)).toBe('developing');
    expect(classifyDiagnosticBand(4, 5)).toBe('strong');
  });
});
