import { describe, expect, it, vi } from 'vitest';
import { PlannerService } from './planner.service.js';

describe('PlannerService', () => {
  it('prioritizes weaker subjects first and computes exam countdown and consistency', async () => {
    const db = {
      select: () => ({
        from: () => ({
          where: () => {
            const rows: unknown[] = [];
            return Object.assign(Promise.resolve(rows), {
              orderBy: () =>
                Object.assign(Promise.resolve(rows), {
                  limit: async () => rows,
                }),
            });
          },
        }),
      }),
    };
    const progressService = {
      getProgramProgress: vi.fn().mockResolvedValue({
        programId: 'prog-ce',
        programCode: 'CE',
        programName: 'Civil Engineering',
        streakCount: 3,
        checkedInToday: true,
        lessonsCompleted: 4,
        lessonsTotal: 10,
        flashcardsReviewed: 5,
        flashcardsTotal: 20,
        examsCompleted: 1,
        averageExamPct: 68,
        overallReadinessPct: 50,
        subjects: [
          {
            subjectCode: 'MSTE',
            subjectName: 'Mathematics',
            lessonsCompleted: 3,
            lessonsTotal: 5,
            flashcardsReviewed: 4,
            flashcardsTotal: 10,
            masteryPct: 82,
          },
          {
            subjectCode: 'ST',
            subjectName: 'Structural Engineering',
            lessonsCompleted: 1,
            lessonsTotal: 5,
            flashcardsReviewed: 1,
            flashcardsTotal: 10,
            masteryPct: 28,
          },
        ],
        recentExams: [],
      }),
      getCurrentProgramSeason: vi.fn().mockResolvedValue(null),
    };
    const learningService = {
      getProgramOverview: vi.fn().mockResolvedValue({
        topics: [],
        lessons: [
          {
            id: 'l1',
            subjectId: 's2',
            subjectCode: 'ST',
            title: 'Beam Shear & Moment',
            summary: '',
            bodyMarkdown: '',
            isFreePreview: true,
            locked: false,
            completed: false,
            materials: [],
          },
        ],
        practiceQuestions: [],
        flashcards: [],
      }),
    };
    const usersService = {
      findById: vi.fn().mockResolvedValue({
        id: 'u1',
        targetExamDate: '2026-12-26',
      }),
    };

    const service = new PlannerService(
      db as never,
      progressService as never,
      learningService as never,
      usersService as never,
    );

    const planner = await service.getStudyPlanner(
      'u1',
      'prog-ce',
      new Date('2026-12-16T02:00:00Z'),
    );

    expect(planner.daysUntilExam).toBe(10);
    expect(planner.weakTopics[0]).toMatchObject({
      subjectCode: 'ST',
      priority: 'high',
      masteryPct: 28,
    });
    expect(planner.weakTopics[1]).toMatchObject({
      subjectCode: 'MSTE',
      priority: 'low',
      masteryPct: 82,
    });
    expect(planner.recommendations.join(' ')).toContain('Prioritize ST');
    expect(planner.recommendations.join(' ')).toContain('Beam Shear & Moment');
  });
});
