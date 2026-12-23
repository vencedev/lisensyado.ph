import { describe, expect, it } from 'vitest';
import {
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
