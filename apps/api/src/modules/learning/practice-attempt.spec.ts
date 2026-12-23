import { describe, expect, it } from 'vitest';
import { validate } from 'class-validator';
import { StartPracticeAttemptDto } from './practice-attempt.dto.js';
import {
  PracticeAttemptService,
  collectDescendantSubjectIds,
  selectQuestionsByIds,
  selectOneQuestionPerLesson,
} from './practice-attempt.service.js';

describe('StartPracticeAttemptDto', () => {
  it('accepts random practice with more than 50 selected questions', async () => {
    const questionIds = Array.from(
      { length: 51 },
      (_, index) =>
        `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    );
    const dto = Object.assign(new StartPracticeAttemptDto(), {
      sourceType: 'random',
      sourceId: '00000000-0000-4000-8000-000000000001',
      questionCount: questionIds.length,
      questionIds,
    });

    expect(await validate(dto)).toHaveLength(0);
  });
});

describe('collectDescendantSubjectIds', () => {
  it('collects root topic and all nested descendant subtopics', () => {
    const subjects = [
      { id: 'root', parentId: null },
      { id: 'child-1', parentId: 'root' },
      { id: 'child-2', parentId: 'root' },
      { id: 'grandchild', parentId: 'child-1' },
      { id: 'other-root', parentId: null },
    ];
    const result = collectDescendantSubjectIds(subjects, 'root');
    expect(Array.from(result).sort()).toEqual([
      'child-1',
      'child-2',
      'grandchild',
      'root',
    ]);
  });

  describe('selectQuestionsByIds', () => {
    const questions = [
      {
        questionId: 'q-1',
        subjectId: 'subject-1',
        subjectCode: 'CE',
        type: 'mcq',
        prompt: 'Question 1',
        diagramSvg: null,
        choices: ['A', 'B'],
        answerKey: 'A',
        explanation: 'A',
        detailedSolutionJson: null,
      },
      {
        questionId: 'q-2',
        subjectId: 'subject-2',
        subjectCode: 'CE',
        type: 'numerical',
        prompt: 'Question 2',
        diagramSvg: null,
        choices: [],
        answerKey: '2',
        explanation: '2',
        detailedSolutionJson: null,
      },
    ];

    it('preserves selected order and rejects unavailable questions', () => {
      expect(
        selectQuestionsByIds(questions, ['q-2', 'q-1']).map((q) => q.questionId),
      ).toEqual(['q-2', 'q-1']);
      expect(() => selectQuestionsByIds(questions, ['not-in-program'])).toThrow(
        'One or more selected questions are unavailable.',
      );
    });
  });

  describe('PracticeAttemptService random attempts', () => {
    it('stores only selected, eligible questions and the server timer expiry', async () => {
      const questionRows = Array.from({ length: 51 }, (_, index) => ({
        questionId: index === 0 ? 'q-free' : `q-free-${index}`,
        subjectId: 'subject-1',
        subjectCode: 'CE',
        type: 'mcq',
        prompt: `Free question ${index + 1}`,
        diagramSvg: null,
        choicesJson: '["A","B"]',
        answerKey: 'A',
        explanation: 'A',
        detailedSolutionJson: null,
        isFreePreview: true,
      }));
      questionRows.push({
        questionId: 'q-locked',
        subjectId: 'subject-2',
        subjectCode: 'CE',
        type: 'mcq',
        prompt: 'Locked question',
        diagramSvg: null,
        choicesJson: '["A","B"]',
        answerKey: 'A',
        explanation: 'A',
        detailedSolutionJson: null,
        isFreePreview: false,
      });
      let insertedValues: Record<string, unknown> | undefined;
      const db = {
        select: () => ({
          from: () => ({
            innerJoin: () => ({
              where: async () => questionRows,
            }),
          }),
        }),
        insert: () => ({
          values: (values: Record<string, unknown>) => {
            insertedValues = values;
            return {
              returning: async () => [
                {
                  ...values,
                  id: 'attempt-1',
                  correctCount: null,
                  scorePercentage: null,
                  submittedAt: null,
                },
              ],
            };
          },
        }),
      };
      const service = new PracticeAttemptService(
        db as never,
        { isRegistered: vi.fn().mockResolvedValue(true) } as never,
        { hasActiveEntitlement: vi.fn().mockResolvedValue(false) } as never,
      );

      const attempt = await service.startAttempt('user-1', {
        sourceType: 'random',
        sourceId: 'program-1',
        questionCount: 1,
        questionIds: ['q-free'],
        sourceTitle: 'Random Practice',
        timed: true,
        durationSeconds: 60,
      });

      expect(attempt.questions.map((question) => question.questionId)).toEqual([
        'q-free',
      ]);
      expect(attempt.questions[0]).not.toHaveProperty('correctAnswer');
      expect(insertedValues).toMatchObject({
        sourceType: 'random',
        timed: true,
        durationSeconds: 60,
      });
      expect(insertedValues).toMatchObject({
        questionSnapshotJson: [
          expect.objectContaining({ questionId: 'q-free' }),
        ],
      });
      expect(
        new Date(attempt.expiresAt!).getTime() -
          new Date(attempt.startedAt).getTime(),
      ).toBe(60_000);

      const selectedQuestionIds = questionRows
        .slice(0, 51)
        .map((question) => question.questionId);
      const expandedAttempt = await service.startAttempt('user-1', {
        sourceType: 'random',
        sourceId: 'program-1',
        questionCount: selectedQuestionIds.length,
        questionIds: selectedQuestionIds,
      });
      expect(expandedAttempt.questions).toHaveLength(51);

      await expect(
        service.startAttempt('user-1', {
          sourceType: 'random',
          sourceId: 'program-1',
          questionCount: 1,
          questionIds: ['q-locked'],
        }),
      ).rejects.toThrow('One or more selected questions are unavailable.');
    });

    it('keeps topic and lesson attempts limited to 50 questions', async () => {
      const service = new PracticeAttemptService(
        null,
        {} as never,
        {} as never,
      );

      await expect(
        service.startAttempt('user-1', {
          sourceType: 'lesson',
          sourceId: 'lesson-1',
          questionCount: 51,
        }),
      ).rejects.toThrow(
        'Topic and lesson practice is limited to 50 questions.',
      );
    });
  });

  describe('selectOneQuestionPerLesson', () => {
    const questions = [
      {
        questionId: 'q-1',
        subjectId: 'subtopic-a',
        sourceLessonId: 'lesson-a',
        type: 'mcq',
        prompt: 'Question A1',
        diagramSvg: null,
        choices: ['A', 'B'],
        answerKey: 'A',
        explanation: 'A',
        detailedSolutionJson: null,
      },
      {
        questionId: 'q-2',
        subjectId: 'subtopic-a',
        sourceLessonId: 'lesson-a',
        type: 'mcq',
        prompt: 'Question A2',
        diagramSvg: null,
        choices: ['A', 'B'],
        answerKey: 'B',
        explanation: 'B',
        detailedSolutionJson: null,
      },
      {
        questionId: 'q-3',
        subjectId: 'subtopic-b',
        sourceLessonId: 'lesson-b',
        type: 'numerical',
        prompt: 'Question B',
        diagramSvg: null,
        choices: [],
        answerKey: '3',
        explanation: '3',
        detailedSolutionJson: null,
      },
    ];

    it('selects exactly one question for every lesson and groups it under its root Topic', () => {
      const snapshot = selectOneQuestionPerLesson(
        [
          { id: 'lesson-a', title: 'Lesson A', topicCode: 'PSAD' },
          { id: 'lesson-b', title: 'Lesson B', topicCode: 'MSTE' },
        ],
        questions,
      );

      expect(snapshot).toHaveLength(2);
      expect(snapshot.map((item) => item.subjectCode)).toEqual(['PSAD', 'MSTE']);
      expect(snapshot.map((item) => item.questionId)).toContain('q-3');
      expect(['q-1', 'q-2']).toContain(snapshot[0]?.questionId);
    });

    it('rejects a diagnostic when any included lesson has no eligible question', () => {
      expect(() =>
        selectOneQuestionPerLesson(
          [
            { id: 'lesson-a', title: 'Lesson A', topicCode: 'PSAD' },
            { id: 'lesson-missing', title: 'Lesson with no item', topicCode: 'HGE' },
          ],
          questions,
        ),
      ).toThrow(/Lesson with no item/);
    });
  });

  it('handles cycles safely without looping infinitely', () => {
    const subjects = [
      { id: 'a', parentId: 'b' },
      { id: 'b', parentId: 'a' },
    ];
    expect(Array.from(collectDescendantSubjectIds(subjects, 'a')).sort()).toEqual([
      'a',
      'b',
    ]);
  });
});
