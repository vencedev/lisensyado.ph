import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { RolesGuard } from '../auth/roles.guard.js';
import { ContentController } from './content.controller.js';
import { ContentService } from './content.service.js';

describe('ContentService & ContentController', () => {
  it('rejects MCQ questions with fewer than 2 choices', async () => {
    const service = new ContentService(null);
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
});
