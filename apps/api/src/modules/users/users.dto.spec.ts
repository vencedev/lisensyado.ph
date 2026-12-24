import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { CompleteOnboardingProfileDto } from './users.dto.js';

describe('CompleteOnboardingProfileDto', () => {
  it('requires a non-empty nickname and school name', async () => {
    const errors = await validate(
      Object.assign(new CompleteOnboardingProfileDto(), {
        nickname: '  ',
        schoolName: '  ',
      }),
    );

    expect(errors.map(({ property }) => property)).toEqual(
      expect.arrayContaining(['nickname', 'schoolName']),
    );
  });
});
