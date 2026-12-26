import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { RolesGuard } from '../auth/roles.guard.js';
import {
  flashcards,
  lessonDrafts,
  lessonEditorLocks,
  lessons,
  questions,
  subjects,
} from '../../db/schema.js';
import { ContentController } from './content.controller.js';
import {
  ContentService,
  normalizeEmbeddedLessonDocument,
  normalizeLessonVideoUrl,
  validateLessonMaterialUpload,
} from './content.service.js';
import {
  LessonDraftsService,
  assertAssessmentItemProgramScope,
  assertQuestionBlocksArePublishable,
  hydrateDraftAssessmentBlocks,
  sanitizePublishedLessonDocument,
} from './lesson-drafts.service.js';
import {
  ImportEmbeddedLessonDocumentDto,
  LessonMaterialUploadRequestDto,
  ReorderTopicLessonsDto,
} from './content.dto.js';

function subjectContentTransaction(contentTables: unknown[] = []) {
  function selectBuilder() {
    let table: unknown;
    const builder = {
      from(value: unknown) {
        table = value;
        return builder;
      },
      where() {
        return builder;
      },
      limit: async () =>
        contentTables.includes(table) ? [{ id: 'content-1' }] : [],
    };
    return builder;
  }
  return { select: selectBuilder } as never;
}

function lessonOrderDatabase(
  editorLocks: Array<{ lessonId: string }> = [],
) {
  const lessonRows = [
    { id: 'lesson-1', sortOrder: 0 },
    { id: 'lesson-2', sortOrder: 1 },
  ];
  const draftRows = [
    { lessonId: 'lesson-1', sortOrder: 0 },
    { lessonId: 'lesson-2', sortOrder: 1 },
  ];
  const updates: Array<{ table: unknown; values: Record<string, unknown> }> =
    [];
  const transaction = {
    select() {
      let table: unknown;
      const rowsForTable = () => {
        if (table === subjects) return [{ id: 'subject-1' }];
        if (table === lessons) return lessonRows;
        if (table === lessonDrafts) return draftRows;
        if (table === lessonEditorLocks) return editorLocks;
        return [];
      };
      const builder = {
        from(value: unknown) {
          table = value;
          return builder;
        },
        where() {
          return table === lessonEditorLocks
            ? Promise.resolve(rowsForTable())
            : builder;
        },
        orderBy() {
          return builder;
        },
        for() {
          return Promise.resolve(rowsForTable());
        },
      };
      return builder;
    },
    update(table: unknown) {
      return {
        set(values: Record<string, unknown>) {
          return {
            where: async () => {
              updates.push({ table, values });
            },
          };
        },
      };
    },
  };
  return {
    db: {
      transaction: async (
        callback: (tx: typeof transaction) => Promise<void>,
      ) => callback(transaction),
    },
    updates,
  };
}

describe('ContentService & ContentController', () => {
  it('accepts and retains an embedded lesson document object', () => {
    const dto = plainToInstance(ImportEmbeddedLessonDocumentDto, {
      document: { title: 'Beam basics', blocks: [] },
    });
    expect(validateSync(dto)).toEqual([]);
    expect(dto.document).toEqual({ title: 'Beam basics', blocks: [] });
  });

  it('validates a unique, non-empty Topic lesson order', () => {
    const valid = plainToInstance(ReorderTopicLessonsDto, {
      lessonIds: [
        '11111111-1111-4111-8111-111111111111',
        '22222222-2222-4222-8222-222222222222',
      ],
    });
    expect(validateSync(valid)).toEqual([]);

    for (const lessonIds of [
      [],
      [
        '11111111-1111-4111-8111-111111111111',
        '11111111-1111-4111-8111-111111111111',
      ],
      ['not-a-uuid'],
    ]) {
      const invalid = plainToInstance(ReorderTopicLessonsDto, { lessonIds });
      expect(validateSync(invalid).length).toBeGreaterThan(0);
    }
  });

  it('reorders a Topic transactionally and updates any existing lesson drafts', async () => {
    const { db, updates } = lessonOrderDatabase();
    const service = new ContentService(db as never, {} as never);

    await service.reorderTopicLessons(
      'subject-1',
      ['lesson-2', 'lesson-1'],
      'admin-1',
    );

    expect(updates).toHaveLength(4);
    expect(
      updates
        .filter((update) => update.table === lessons)
        .map((update) => update.values.sortOrder),
    ).toEqual([0, 1]);
    const draftUpdates = updates.filter(
      (update) => update.table === lessonDrafts,
    );
    expect(draftUpdates.map((update) => update.values.sortOrder)).toEqual([
      0, 1,
    ]);
    expect(draftUpdates[0]?.values.updatedBy).toBe('admin-1');
    expect(draftUpdates[0]?.values.version).toBeDefined();
  });

  it('rejects stale lesson lists and active editors without updating order', async () => {
    const staleOrder = lessonOrderDatabase();
    const staleService = new ContentService(staleOrder.db as never, {} as never);
    await expect(
      staleService.reorderTopicLessons(
        'subject-1',
        ['lesson-1', 'lesson-2', 'lesson-3'],
        'admin-1',
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(staleOrder.updates).toHaveLength(0);

    const lockedOrder = lessonOrderDatabase([{ lessonId: 'lesson-1' }]);
    const lockedService = new ContentService(
      lockedOrder.db as never,
      {} as never,
    );
    await expect(
      lockedService.reorderTopicLessons(
        'subject-1',
        ['lesson-2', 'lesson-1'],
        'admin-1',
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(lockedOrder.updates).toHaveLength(0);
  });

  it('keeps a Lesson mastery set isolated from sibling Lesson questions', async () => {
    const lesson = {
      id: 'lesson-1',
      title: 'Lesson One',
      subjectId: 'subject-1',
      subjectCode: 'MSTE',
      programId: 'program-1',
      isFreePreview: true,
      isPublished: true,
    };
    const lessonQuestion = {
      id: 'lesson-question',
      sourceLessonId: 'lesson-1',
      sourceItemId: 'lesson-item',
      groupKey: null,
      groupOrder: null,
      groupJson: null,
      type: 'mcq',
      difficulty: 'easy',
      tagsJson: '["Past Board Exam · November 2024 CELE · Problem 12"]',
      prompt: 'Question for this Lesson',
      diagramSvg: null,
      choicesJson: '["A","B"]',
      answerKey: 'A',
      explanation: 'Lesson explanation',
      detailedSolutionJson: null,
    };
    const siblingLessonQuestion = {
      ...lessonQuestion,
      id: 'sibling-lesson-question',
      sourceLessonId: 'lesson-2',
      sourceItemId: 'sibling-item',
      prompt: 'Question for another Lesson',
    };
    let queryIndex = 0;
    const db = {
      select: () => {
        const currentQuery = queryIndex++;
        const builder = {
          from: () => builder,
          innerJoin: () => builder,
          leftJoin: () => builder,
          where: () => {
            if (currentQuery === 2) return builder;
            const rows =
              currentQuery === 0
                ? [lesson]
                : currentQuery === 1
                  ? [lessonQuestion]
                  : [siblingLessonQuestion];
            return Object.assign(Promise.resolve(rows), {
              limit: async () => rows,
            });
          },
          getSQL: () => sql`select 1`,
        };
        return builder;
      },
    };
    const service = new ContentService(db as never, {} as never);

    const practiceSet = await service.findLessonPracticeSet('lesson-1');

    expect(practiceSet?.questions.map((question) => question.id)).toEqual([
      'lesson-question',
    ]);
    expect(practiceSet?.questions[0]?.tags).toEqual([
      'Past Board Exam · November 2024 CELE · Problem 12',
    ]);
  });

  it('rejects MCQ questions with fewer than 2 choices', async () => {
    const service = new ContentService(null, {} as never);
    await expect(
      service.createQuestion({
        subjectId: '11111111-1111-1111-1111-111111111111',
        type: 'mcq',
        prompt: 'What is 1+1?',
        choices: ['2'],
        answerKey: '2',
        explanation: 'Basic arithmetic',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('updates only a lesson title, summary, and body in place', async () => {
    let updatedValues: Record<string, unknown> = {};
    const db = {
      update: () => ({
        set: (values: Record<string, unknown>) => {
          updatedValues = values;
          return {
            where: () => ({
              returning: () => Promise.resolve([{ id: 'lesson-1' }]),
            }),
          };
        },
      }),
    };
    const service = new ContentService(db as never, {} as never);

    await expect(
      service.updateLesson('lesson-1', {
        title: ' Updated title ',
        summary: ' Updated summary ',
        bodyMarkdown: ' Updated content ',
      }),
    ).resolves.toBeUndefined();
    expect(updatedValues).toEqual({
      title: 'Updated title',
      summary: 'Updated summary',
      bodyMarkdown: 'Updated content',
    });

    const missingLessonDb = {
      update: () => ({
        set: () => ({
          where: () => ({
            returning: () => Promise.resolve([]),
          }),
        }),
      }),
    };
    const missingLessonService = new ContentService(
      missingLessonDb as never,
      {} as never,
    );
    await expect(
      missingLessonService.updateLesson('missing-lesson', {
        title: 'Updated title',
        summary: 'Updated summary',
        bodyMarkdown: 'Updated content',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('allows deleting a Topic only after its content is removed', async () => {
    const service = new ContentService(null, {} as never);
    await expect(
      service.assertSubjectHasNoContent(
        subjectContentTransaction(),
        'subject-1',
      ),
    ).resolves.toBeUndefined();

    for (const table of [lessons, questions, flashcards]) {
      await expect(
        service.assertSubjectHasNoContent(
          subjectContentTransaction([table]),
          'subject-1',
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    }
  });

  it('blocks reviewees from ContentController authoring endpoints', async () => {
    const guard = new RolesGuard(new Reflector(), {
      hasAllCapabilities: async () => false,
      hasAnyCapability: async () => false,
    } as never);
    const ctx = {
      getHandler: () => ContentController.prototype.createLesson,
      getClass: () => ContentController,
      switchToHttp: () => ({
        getRequest: () => ({ user: { role: 'reviewee' } }),
      }),
    } as never;

    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('accepts PDFs and images without the 5 MB upload restriction', () => {
    expect(
      validateLessonMaterialUpload({
        type: 'pdf',
        contentType: 'application/pdf',
        contentLength: 100 * 1024 * 1024,
      }),
    ).toBe('pdf');
    expect(() =>
      validateLessonMaterialUpload({
        type: 'image',
        contentType: 'application/pdf',
        contentLength: 1024,
      }),
    ).toThrow(BadRequestException);
    expect(
      validateLessonMaterialUpload({
        type: 'image',
        contentType: 'image/png',
        contentLength: 20 * 1024 * 1024,
      }),
    ).toBe('png');
    expect(() =>
      validateLessonMaterialUpload({
        type: 'pdf',
        contentType: 'image/jpeg',
        contentLength: 1024,
      }),
    ).toThrow(BadRequestException);
    expect(() =>
      validateLessonMaterialUpload({
        type: 'image',
        contentType: 'image/webp',
        contentLength: 0,
      }),
    ).toThrow(BadRequestException);

    const invalidRequest = plainToInstance(LessonMaterialUploadRequestDto, {
      type: 'pdf',
      contentType: 'application/pdf',
      contentLength: 1024,
    });
    expect(validateSync(invalidRequest)).toHaveLength(0);
  });

  it('only accepts HTTPS video links without embedded credentials', () => {
    expect(normalizeLessonVideoUrl('https://video.example/watch/1')).toBe(
      'https://video.example/watch/1',
    );
    expect(() => normalizeLessonVideoUrl('javascript:alert(1)')).toThrow(
      BadRequestException,
    );
    expect(() =>
      normalizeLessonVideoUrl('https://user:password@video.example/watch/1'),
    ).toThrow(BadRequestException);
  });

  it('normalizes embedded JSON blocks and reports skipped fields', () => {
    const result = normalizeEmbeddedLessonDocument({
      title: 'Beam basics',
      blocks: [
        { type: 'heading', level: 2, text: 'Introduction' },
        { type: 'paragraph', text: 'A beam carries load.', extra: true },
        { type: 'unsupported-widget', text: 'Drop this' },
      ],
    });

    expect(result.document.blocks).toEqual([
      {
        id: expect.any(String),
        type: 'heading',
        level: 2,
        text: 'Introduction',
      },
      {
        id: expect.any(String),
        type: 'paragraph',
        text: 'A beam carries load.',
      },
    ]);
    expect(result.warnings.join(' ')).toContain('unsupported-widget');
  });

  it('extracts inline question and flashcard blocks into assessment records', () => {
    const result = normalizeEmbeddedLessonDocument({
      blocks: [
        {
          id: 'question-block',
          type: 'question',
          itemKey: 'beam-question-1',
          questionType: 'mcq',
          prompt: 'Which support resists rotation?',
          choices: ['Pin', 'Roller'],
          answerKey: 'Pin',
          explanation: 'A pin resists rotation.',
        },
        {
          id: 'flashcard-block',
          type: 'flashcard',
          itemKey: 'beam-card-1',
          front: 'What does a fixed support resist?',
          back: 'Translation and rotation.',
        },
      ],
    });

    expect(result.questions).toHaveLength(1);
    expect(result.questions[0]).toMatchObject({
      sourceItemId: 'beam-question-1',
      type: 'mcq',
      answerKey: 'Pin',
    });
    expect(result.flashcards).toEqual([
      {
        sourceItemId: 'beam-card-1',
        front: 'What does a fixed support resist?',
        back: 'Translation and rotation.',
      },
    ]);

    const savedAndReloaded = normalizeEmbeddedLessonDocument(result.document);
    expect(savedAndReloaded.questions).toHaveLength(1);
    expect(savedAndReloaded.flashcards).toHaveLength(1);
    expect(savedAndReloaded.warnings).toEqual([]);
  });

  it('removes answer-bearing assessment content from learner documents', () => {
    expect(
      sanitizePublishedLessonDocument({
        title: 'Lesson',
        blocks: [
          {
            id: 'question-block',
            type: 'question',
            itemKey: 'question-key',
            prompt: 'Question prompt',
            choices: ['A', 'B'],
            answerKey: 'A',
            explanation: 'Answer explanation',
          },
          {
            id: 'flashcard-block',
            type: 'flashcard',
            itemKey: 'card-key',
            front: 'Front side',
            back: 'Back side',
          },
          { id: 'paragraph-block', type: 'paragraph', text: 'Lesson text' },
        ],
        questions: [{ answerKey: 'A' }],
        flashcards: [{ back: 'secret' }],
        questionGroups: [{ answerKey: 'secret' }],
      }),
    ).toEqual({
      title: 'Lesson',
      blocks: [
        { id: 'question-block', type: 'question', itemKey: 'question-key' },
        { id: 'flashcard-block', type: 'flashcard', itemKey: 'card-key' },
        { id: 'paragraph-block', type: 'paragraph', text: 'Lesson text' },
      ],
      questions: [],
      flashcards: [],
      questionGroups: [],
    });
  });

  it('only links canonical assessment items from the lesson Program', () => {
    expect(() =>
      assertAssessmentItemProgramScope('question', 'program-1', 'program-2'),
    ).toThrow(ConflictException);
    expect(() =>
      assertAssessmentItemProgramScope('flashcard', 'program-1', 'program-2'),
    ).toThrow(ConflictException);
    expect(() =>
      assertAssessmentItemProgramScope('question', 'program-1', 'program-1'),
    ).not.toThrow();
  });

  it('restores canonical inline content into a new editable draft', () => {
    const group = {
      id: 'group-1',
      label: 'Shared setup',
      stem: 'Use the shared diagram.',
    };
    const hydrated = hydrateDraftAssessmentBlocks(
      {
        title: 'Lesson',
        blocks: [
          { id: 'question-block', type: 'question', itemKey: 'question-1' },
          { id: 'card-block', type: 'flashcard', itemKey: 'card-1' },
        ],
      },
      [
        {
          sourceItemId: 'question-1',
          type: 'mcq',
          prompt: 'Which support resists rotation?',
          diagramSvg: null,
          tagsJson: '["supports"]',
          choicesJson: '["Pin","Roller"]',
          answerKey: 'Pin',
          explanation: 'A pin resists rotation.',
          detailedSolutionJson: null,
          groupKey: 'group-1',
          groupOrder: 1,
          groupJson: group,
        },
      ],
      [{ sourceItemId: 'card-1', front: 'Front', back: 'Back' }],
    );

    expect(hydrated).toMatchObject({
      blocks: [
        {
          id: 'question-block',
          questionType: 'mcq',
          groupId: 'group-1',
          order: 1,
          tags: ['supports'],
          prompt: 'Which support resists rotation?',
          choices: ['Pin', 'Roller'],
          answerKey: 'Pin',
        },
        { id: 'card-block', front: 'Front', back: 'Back' },
      ],
      questionGroups: [group],
    });
    const normalized = normalizeEmbeddedLessonDocument(hydrated);
    expect(normalized.questions[0]).toMatchObject({
      sourceItemId: 'question-1',
      groupId: 'group-1',
      order: 1,
      tags: ['supports'],
    });
    expect(normalized.flashcards[0]).toEqual({
      sourceItemId: 'card-1',
      front: 'Front',
      back: 'Back',
    });
  });

  it('normalizes structured questions and flashcards with stable source ids', () => {
    const source = {
      title: 'Beam basics',
      blocks: [{ type: 'paragraph', text: 'A beam carries load.' }],
      questions: [
        {
          id: 'beam-mcq-1',
          type: 'mcq',
          prompt: 'Which load causes bending?',
          choices: ['Transverse', 'Axial'],
          answerKey: 'Transverse',
          explanation: 'A transverse load creates a bending moment.',
        },
        {
          type: 'numerical',
          prompt: 'What is 2 + 2?',
          answerKey: '4',
          explanation: 'Add the two values.',
        },
        { type: 'unknown', prompt: 'Unsupported item' },
      ],
      flashcards: [
        {
          id: 'shear-definition',
          front: 'What is shear force?',
          back: 'An internal force parallel to a cross-section.',
        },
        { front: 'Missing back' },
      ],
      warnings: ['The source did not specify a material property.'],
    };

    const result = normalizeEmbeddedLessonDocument(source);
    const repeated = normalizeEmbeddedLessonDocument(source);

    expect(result.questions).toHaveLength(2);
    expect(result.questions[0]).toMatchObject({
      sourceItemId: 'beam-mcq-1',
      type: 'mcq',
      choices: ['Transverse', 'Axial'],
    });
    expect(result.questions[1].sourceItemId).toBe(
      repeated.questions[1].sourceItemId,
    );
    expect(result.flashcards).toEqual([
      {
        sourceItemId: 'shear-definition',
        front: 'What is shear force?',
        back: 'An internal force parallel to a cross-section.',
      },
    ]);
    expect(result.document.questions).toHaveLength(2);
    expect(result.document.flashcards).toHaveLength(1);
    expect(result.warnings.join(' ')).toContain('unsupported type');
    expect(result.warnings.join(' ')).toContain('valid front or back');
    expect(result.warnings.join(' ')).toContain(
      'Source note: The source did not specify a material property.',
    );
  });

  it('previews only valid assessment items without writing imported content', async () => {
    let writes = 0;
    const service = new ContentService(subjectContentTransaction([lessons]), {
      putTextObject: async () => {
        writes += 1;
      },
    } as never);

    const preview = await service.previewEmbeddedLessonDocument('lesson-1', {
      document: {
        blocks: [],
        questions: [
          {
            id: 'beam-mcq-1',
            type: 'mcq',
            prompt: 'Which load causes bending?',
            choices: ['Transverse', 'Axial'],
            answerKey: 'Transverse',
            explanation: 'A transverse load creates a bending moment.',
          },
          { id: 'invalid', type: 'other' },
        ],
        flashcards: [
          {
            id: 'beam-card-1',
            front: 'What does shear force resist?',
            back: 'Relative sliding between adjacent sections.',
          },
        ],
      },
    });

    expect(preview).toMatchObject({
      questionCount: 1,
      flashcardCount: 1,
      warnings: [expect.stringContaining('unsupported type')],
    });
    expect(writes).toBe(0);
  });

  it('upserts imported items against their Lesson and inherits its access setting', async () => {
    const lessonId = 'lesson-1';
    const inserted: Array<{
      table: unknown;
      values: Record<string, unknown>;
      conflict: Record<string, unknown>;
    }> = [];
    const deletedObjects: string[] = [];
    let documentObjectKey: string | null = 'lesson-documents/lesson-1/old.json';

    const db = {
      select: () => {
        const builder = {
          from: () => builder,
          where: () => builder,
          limit: async () => [
            {
              id: lessonId,
              subjectId: 'subject-1',
              isFreePreview: true,
              documentObjectKey,
            },
          ],
        };
        return builder;
      },
      transaction: async (callback: (tx: never) => Promise<void>) =>
        callback({
          insert: (table: unknown) => ({
            values: (values: Record<string, unknown>) => ({
              onConflictDoUpdate: async (conflict: Record<string, unknown>) => {
                inserted.push({ table, values, conflict });
              },
            }),
          }),
          update: () => ({
            set: (values: { documentObjectKey: string }) => ({
              where: () => ({
                returning: async () => {
                  documentObjectKey = values.documentObjectKey;
                  return [{ id: lessonId }];
                },
              }),
            }),
          }),
        } as never),
    };
    const storage = {
      putTextObject: async () => undefined,
      deleteObject: async (key: string) => {
        deletedObjects.push(key);
      },
    };
    const service = new ContentService(db as never, storage as never);
    const document = {
      title: 'Beam basics',
      blocks: [],
      questions: [
        {
          id: 'beam-question-1',
          type: 'mcq',
          prompt: 'Which load causes bending?',
          choices: ['Transverse', 'Axial'],
          answerKey: 'Transverse',
          explanation: 'A transverse load creates a bending moment.',
        },
      ],
      flashcards: [
        {
          id: 'beam-card-1',
          front: 'What does shear force resist?',
          back: 'Relative sliding between adjacent sections.',
        },
      ],
    };

    const first = await service.importEmbeddedLessonDocument(lessonId, {
      document,
    });
    const firstItemIds = inserted.map((entry) => entry.values.sourceItemId);
    const second = await service.importEmbeddedLessonDocument(lessonId, {
      document,
    });

    expect(first.questionCount).toBe(1);
    expect(first.flashcardCount).toBe(1);
    expect(first.objectKey).not.toBe(second.objectKey);
    expect(firstItemIds).toEqual(['beam-question-1', 'beam-card-1']);
    expect(inserted).toHaveLength(4);
    expect(inserted[0].values).toMatchObject({
      subjectId: 'subject-1',
      isFreePreview: true,
      sourceLessonId: lessonId,
      sourceItemId: 'beam-question-1',
    });
    expect(inserted[0].conflict.target).toEqual([
      questions.sourceLessonId,
      questions.sourceItemId,
    ]);
    expect(inserted[1].values).toMatchObject({
      subjectId: 'subject-1',
      isFreePreview: true,
      sourceLessonId: lessonId,
      sourceItemId: 'beam-card-1',
    });
    expect(inserted[1].conflict.target).toEqual([
      flashcards.sourceLessonId,
      flashcards.sourceItemId,
    ]);
    expect(deletedObjects).toEqual([
      'lesson-documents/lesson-1/old.json',
      first.objectKey,
    ]);
    expect(documentObjectKey).toBe(second.objectKey);
  });

  it('rejects embedded lesson documents larger than 5 MB', () => {
    expect(() =>
      normalizeEmbeddedLessonDocument({
        blocks: [
          {
            type: 'paragraph',
            text: 'x'.repeat(5 * 1024 * 1024),
          },
        ],
      }),
    ).toThrow(BadRequestException);
  });

  it('accepts a clean self-contained technical diagram block', () => {
    const result = normalizeEmbeddedLessonDocument({
      blocks: [
        {
          id: 'beam-cross-section',
          type: 'diagram',
          svg: '<svg viewBox="0 0 100 100"><rect width="100" height="100"/><text x="10" y="20">Beam</text></svg>',
          alt: 'Beam cross-section',
          caption: 'Rectangular beam section',
        },
      ],
    });

    expect(result.document.blocks).toEqual([
      {
        id: 'beam-cross-section',
        type: 'diagram',
        svg: '<svg viewBox="0 0 100 100"><rect width="100" height="100"/><text x="10" y="20">Beam</text></svg>',
        alt: 'Beam cross-section',
        caption: 'Rectangular beam section',
      },
    ]);
  });

  it('normalizes image URL aliases into a portable image block', () => {
    const result = normalizeEmbeddedLessonDocument({
      blocks: [
        {
          id: 'beam-image',
          type: 'image',
          src: 'https://example.test/beam.png',
          alt: 'Beam',
          caption: 'Beam section',
        },
        {
          id: 'base64-image',
          type: 'image',
          base64: 'AAAA',
          alt: 'Encoded beam',
        },
      ],
    });

    expect(result.document.blocks).toEqual([
      {
        id: 'beam-image',
        type: 'image',
        url: 'https://example.test/beam.png',
        alt: 'Beam',
        caption: 'Beam section',
      },
      {
        id: 'base64-image',
        type: 'image',
        url: 'data:image/png;base64,AAAA',
        alt: 'Encoded beam',
      },
    ]);
  });

  it('warns when a diagram only provides a non-portable diagramId', () => {
    const result = normalizeEmbeddedLessonDocument({
      blocks: [
        {
          id: 'beam-diagram',
          type: 'diagram',
          diagramId: 'beam-stress-strain',
          alt: 'Beam diagram',
          caption: 'Stress and strain',
        },
      ],
    });

    expect(result.document.blocks).toEqual([]);
    expect(result.warnings.join(' ')).toContain('beam-stress-strain');
  });

  it('rejects active or externally referenced SVG content', () => {
    const result = normalizeEmbeddedLessonDocument({
      blocks: [
        {
          type: 'diagram',
          svg: '<svg onload="alert(1)" viewBox="0 0 10 10"><script>alert(1)</script></svg>',
          alt: 'Unsafe diagram',
        },
      ],
    });

    expect(result.document.blocks).toEqual([]);
    expect(result.warnings.join(' ')).toContain('unsafe SVG');
  });

  it('extracts question tags and safe inline SVG diagrams', () => {
    const result = normalizeEmbeddedLessonDocument({
      title: 'Integral Calculus 1',
      blocks: [],
      questions: [
        {
          id: 'prob-01',
          type: 'mcq',
          tags: ['Past Board Exam', 'CE Board - Nov 2019'],
          prompt: 'Find the area bounded by the curve.',
          diagram:
            '<svg viewBox="0 0 10 10"><line x1="0" y1="0" x2="10" y2="10" /></svg>',
          choices: ['A. 1', 'B. 2', 'C. 3', 'D. 4'],
          answerKey: 'B. 2',
          explanation: 'Integrating yields 2.',
        },
        {
          id: 'prob-02',
          type: 'mcq',
          tags: [],
          prompt: 'Unsafe SVG check.',
          diagram: '<svg><script>alert(1)</script></svg>',
          choices: ['A. 1', 'B. 2'],
          answerKey: 'A. 1',
          explanation: 'Unsafe SVG should be stripped.',
        },
      ],
    });

    expect(result.questions[0]).toMatchObject({
      sourceItemId: 'prob-01',
      tags: ['Past Board Exam', 'CE Board - Nov 2019'],
      diagram:
        '<svg viewBox="0 0 10 10"><line x1="0" y1="0" x2="10" y2="10" /></svg>',
    });
    expect(result.questions[1]?.diagram).toBe('');
    expect(result.warnings.join(' ')).toContain('unsafe SVG');
  });

  it('normalizes structured detailedSolution on imported questions', () => {
    const result = normalizeEmbeddedLessonDocument({
      title: 'Structural Analysis',
      blocks: [],
      questions: [
        {
          id: 'beam-01',
          type: 'mcq',
          prompt: 'Compute maximum moment.',
          choices: ['A. 10 kN-m', 'B. 20 kN-m'],
          answerKey: 'B. 20 kN-m',
          explanation: 'M = wL^2 / 8',
          detailedSolution: {
            givenValues: ['w = 10 kN/m', 'L = 4 m'],
            requiredVariables: ['M_max'],
            formulaSelection: 'M = \\frac{wL^2}{8}',
            steps: ['M = (10)(4^2)/8 = 20 kN-m'],
            unitsAndFinalAnswer: '20 kN-m',
            engineeringConcept: 'Simply supported beam under UDL.',
            incorrectChoices: [
              { choice: 'A. 10 kN-m', reason: 'Forgot to square L.' },
            ],
          },
        },
      ],
    });

    expect(result.questions[0]?.detailedSolution).toEqual({
      givenValues: ['w = 10 kN/m', 'L = 4 m'],
      requiredVariables: ['M_max'],
      formulaSelection: 'M = \\frac{wL^2}{8}',
      steps: ['M = (10)(4^2)/8 = 20 kN-m'],
      unitsAndFinalAnswer: '20 kN-m',
      engineeringConcept: 'Simply supported beam under UDL.',
      incorrectChoices: [
        { choice: 'A. 10 kN-m', reason: 'Forgot to square L.' },
      ],
    });
  });

  it('normalizes v3 metadata, questionGroups, rich table cells, and grouped question fields', () => {
    const result = normalizeEmbeddedLessonDocument({
      title: 'Determinacy of Structures',
      metadata: {
        source: 'CE Handout',
        warningStatus: 'all_resolved',
        totalGroups: 1,
        totalQuestions: 2,
      },
      blocks: [
        {
          id: 'connections-tbl',
          type: 'table',
          headers: ['Type', 'Equations'],
          rows: [
            [
              {
                text: 'Internal Hinge',
                diagram: {
                  svg: "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'><circle cx='10' cy='10' r='5'/></svg>",
                  alt: 'Hinge pin',
                },
              },
              { lines: ['\\(\\Sigma F_x \\neq 0\\)', '\\(\\Sigma M = 0\\)'] },
            ],
            [
              {
                text: 'Bad SVG cell',
                diagram: {
                  svg: '<svg><script>alert(1)</script></svg>',
                  alt: 'Unsafe',
                },
              },
              '1',
            ],
          ],
        },
      ],
      questionGroups: [
        {
          id: 'problem-1',
          label: 'Problem 1',
          answerSource: 'Printed Key',
          stem: 'Shared beam stem.',
          diagram: {
            svg: "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 40'><rect width='100' height='40'/></svg>",
            alt: 'Beam diagram',
            caption: 'Fig 1',
          },
          questionIds: ['problem-1-01', 'problem-1-02'],
        },
      ],
      questions: [
        {
          id: 'problem-1-01',
          groupId: 'problem-1',
          order: 1,
          type: 'mcq',
          prompt: 'Sub-question 1',
          choices: ['10', '20'],
          answerKey: 'A',
          explanation: 'Step 1',
        },
        {
          id: 'problem-1-02',
          groupId: 'problem-1',
          order: 2,
          type: 'numerical',
          prompt: 'Sub-question 2',
          answerKey: '200 mm',
          accepted: [200, 204],
          tol: 0.5,
          explanation: 'Step 2',
        },
      ],
      warnings: [],
    });

    expect(result.document.version).toBe(3);
    expect(result.document.metadata).toMatchObject({
      source: 'CE Handout',
      totalGroups: 1,
      totalQuestions: 2,
    });
    expect(result.document.questionGroups).toHaveLength(1);
    const groups = result.document.questionGroups as Array<Record<string, unknown>>;
    expect(groups[0]?.diagram).toMatchObject({ alt: 'Beam diagram', caption: 'Fig 1' });
    expect(result.questions[0]).toMatchObject({
      sourceItemId: 'problem-1-01',
      groupId: 'problem-1',
      order: 1,
    });
    expect(result.questions[1]).toMatchObject({
      sourceItemId: 'problem-1-02',
      accepted: [200, 204],
      tol: 0.5,
    });
    const tbl = (result.document.blocks as Array<Record<string, unknown>>)[0];
    const rows = tbl.rows as Array<Array<Record<string, unknown>>>;
    expect(rows[0]?.[0]?.diagram).toMatchObject({ alt: 'Hinge pin' });
    expect(rows[0]?.[1]?.lines).toEqual([
      '\\(\\Sigma F_x \\neq 0\\)',
      '\\(\\Sigma M = 0\\)',
    ]);
    expect(rows[1]?.[0]?.diagram).toBeUndefined();
    expect(result.warnings.join(' ')).toContain('unsafe SVG');
  });
});

describe('lesson editor media and navigation', () => {
  it.each(['individual', 'group'])(
    'rejects an unowned %s image before storing the draft',
    async (kind) => {
      const assetId = '1404b719-557f-4906-bbff-3e823988777f';
      const db = {
        select: () => ({
          from: (table: unknown) => ({
            where: () =>
              table === subjects
                ? { limit: async () => [{ id: 'subject' }] }
                : [],
          }),
        }),
      };
      const service = new LessonDraftsService(db as never, {} as never);
      const document =
        kind === 'group'
          ? {
              blocks: [{ type: 'question', groupId: 'G' }],
              questionGroups: [{ id: 'G', image: { assetId } }],
            }
          : { blocks: [{ type: 'question', assetId }] };
      await expect(
        service.createDraft(
          {
            subjectId: 'subject',
            title: 'Loads',
            summary: 'Summary',
            bodyMarkdown: 'Overview',
            document,
          },
          'admin',
        ),
      ).rejects.toThrow(/does not belong/);
    },
  );

  it('retains shared and individual problem images without sharing assessment answers', () => {
    const draft = normalizeEmbeddedLessonDocument({
      blocks: [
        { type: 'toc', title: 'Sections' },
        { type: 'heading', text: 'Forces', level: 2 },
        ...['A', 'B'].map((itemKey) => ({
          type: 'question',
          itemKey,
          groupId: ' G1 ',
          questionType: 'mcq',
          prompt: 'Choose the load',
          choices: ['One', 'Two'],
          answerKey: 'Two',
          explanation: 'Private explanation',
          assetId: 'problem-' + itemKey,
          imageCaption: 'Caption',
          imageAlt: 'Beam',
        })),
      ],
      questionGroups: [
        {
          id: 'G1',
          label: 'Case 1',
          stem: 'Given a beam',
          answerSource: 'Private notes',
          pastBoardExamLabel: 'November 2024 CELE · Problem 12',
          image: { assetId: 'shared', alt: 'Group diagram', caption: 'Shared' },
        },
        { id: 'unused', stem: 'Hidden', image: { assetId: 'not-linked' } },
      ],
    });
    expect(draft.questions.map((q) => q.groupId)).toEqual(['G1', 'G1']);
    const saved = normalizeEmbeddedLessonDocument(draft.document);
    const published = sanitizePublishedLessonDocument(saved.document);
    expect(published.blocks).toMatchObject([
      { type: 'toc', title: 'Sections' },
      { type: 'heading' },
      {
        groupId: 'G1',
        assetId: 'problem-A',
        imageAlt: 'Beam',
        imageCaption: 'Caption',
      },
      { groupId: 'G1', assetId: 'problem-B' },
    ]);
    expect(published.questionGroups).toEqual([
      {
        id: 'G1',
        label: 'Case 1',
        stem: 'Given a beam',
        pastBoardExamLabel: 'November 2024 CELE · Problem 12',
        image: { assetId: 'shared', alt: 'Group diagram', caption: 'Shared' },
      },
    ]);
    expect(JSON.stringify(published)).not.toMatch(
      /Private|answerKey|not-linked/,
    );
  });

  it('rejects publishing when a grouped question block has no valid assessment item', () => {
    const source = {
      blocks: [
        {
          id: 'first-block',
          type: 'question',
          itemKey: 'first-question',
          groupId: 'case-1',
          questionType: 'mcq',
          prompt: 'First sub-question?',
          choices: ['A', 'B'],
          answerKey: 'A',
          explanation: 'First explanation.',
        },
        {
          id: 'second-block',
          type: 'question',
          itemKey: 'second-question',
          groupId: 'case-1',
          questionType: 'mcq',
          prompt: 'Second sub-question?',
          choices: ['A', 'B'],
          answerKey: '',
          explanation: 'Second explanation.',
        },
      ],
      questionGroups: [
        {
          id: 'case-1',
          questionIds: ['first-question', 'second-question'],
        },
      ],
    };
    const normalized = normalizeEmbeddedLessonDocument(source);

    expect(normalized.questions.map((question) => question.sourceItemId)).toEqual([
      'first-question',
    ]);
    expect(() =>
      assertQuestionBlocksArePublishable(
        normalized.document,
        normalized.questions,
      ),
    ).toThrow(BadRequestException);

    const corrected = normalizeEmbeddedLessonDocument({
      ...source,
      blocks: source.blocks.map((block) =>
        block.itemKey === 'second-question'
          ? { ...block, answerKey: 'B' }
          : block,
      ),
    });
    expect(corrected.questions).toHaveLength(2);
    expect(() =>
      assertQuestionBlocksArePublishable(
        corrected.document,
        corrected.questions,
      ),
    ).not.toThrow();
  });

  it.each([
    'https://youtu.be/abcdefghijk',
    'https://player.vimeo.com/video/12345',
    'https://media.example/beam.mp4?x=2',
  ])('round trips %s', (url) => {
    const result = normalizeEmbeddedLessonDocument({
      blocks: [{ type: 'video', url, assetId: '' }],
    });
    expect(result.document.blocks).toMatchObject([{ type: 'video', url }]);
  });

  it.each([
    'http://media.example/a.mp4',
    'https://me:secret@media.example/b.mp4',
    'https://example.com/embed/123',
    'https://youtube.com/watch?v=',
  ])('rejects unsupported video %s', (url) => {
    expect(() =>
      normalizeEmbeddedLessonDocument({ blocks: [{ type: 'video', url }] }),
    ).toThrow(BadRequestException);
  });
});
