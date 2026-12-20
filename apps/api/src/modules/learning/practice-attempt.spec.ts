import { describe, expect, it } from 'vitest';
import {
  collectDescendantSubjectIds,
  selectOneQuestionPerLesson,
} from './practice-attempt.service.js';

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
