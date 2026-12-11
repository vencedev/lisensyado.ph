import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { RolesGuard } from '../auth/roles.guard.js';
import { ContentController } from './content.controller.js';
import {
  ContentService,
  normalizeLessonVideoUrl,
  validateLessonMaterialUpload,
} from './content.service.js';

describe('ContentService & ContentController', () => {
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
});
