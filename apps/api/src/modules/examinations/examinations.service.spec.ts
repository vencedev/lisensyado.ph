import { ConflictException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  EXAM_GRACE_MS,
  ExaminationsService,
  scoreAttemptItems,
} from './examinations.service.js';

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
