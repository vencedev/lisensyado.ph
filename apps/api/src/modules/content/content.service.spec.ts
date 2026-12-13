import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { RolesGuard } from '../auth/roles.guard.js';
import { flashcards, lessons, questions } from '../../db/schema.js';
import { ContentController } from './content.controller.js';
import {
  ContentService,
  normalizeEmbeddedLessonDocument,
  normalizeLessonVideoUrl,
  validateLessonMaterialUpload,
} from './content.service.js';
import { ImportEmbeddedLessonDocumentDto } from './content.dto.js';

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

describe('ContentService & ContentController', () => {
  it('accepts and retains an embedded lesson document object', () => {
    const dto = plainToInstance(ImportEmbeddedLessonDocumentDto, {
      document: { title: 'Beam basics', blocks: [] },
    });

    expect(validateSync(dto)).toEqual([]);
    expect(dto.document).toEqual({ title: 'Beam basics', blocks: [] });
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
      service.assertSubjectHasNoContent(subjectContentTransaction(), 'subject-1'),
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

  it('blocks reviewees from ContentController authoring endpoints', () => {
    const guard = new RolesGuard(new Reflector());
    const ctx = {
      getHandler: () => ({}),
      getClass: () => ContentController,
      switchToHttp: () => ({
        getRequest: () => ({ user: { role: 'reviewee' } }),
      }),
    } as never;

    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('enforces supported material types and per-type size limits', () => {
    expect(
      validateLessonMaterialUpload({
        type: 'pdf',
        contentType: 'application/pdf',
        contentLength: 25 * 1024 * 1024,
      }),
    ).toBe('pdf');
    expect(() =>
      validateLessonMaterialUpload({
        type: 'pdf',
        contentType: 'image/png',
        contentLength: 1024,
      }),
    ).toThrow(BadRequestException);
    expect(() =>
      validateLessonMaterialUpload({
        type: 'image',
        contentType: 'image/jpeg',
        contentLength: 10 * 1024 * 1024 + 1,
      }),
    ).toThrow(BadRequestException);
    expect(() =>
      validateLessonMaterialUpload({
        type: 'pdf',
        contentType: 'application/pdf',
        contentLength: 0,
      }),
    ).toThrow(BadRequestException);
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
      { id: expect.any(String), type: 'heading', level: 2, text: 'Introduction' },
      { id: expect.any(String), type: 'paragraph', text: 'A beam carries load.' },
    ]);
    expect(result.warnings.join(' ')).toContain('unsupported-widget');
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
});
