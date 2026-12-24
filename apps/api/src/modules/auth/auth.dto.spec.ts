import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { RegisterDto } from './auth.dto.js';

describe('RegisterDto', () => {
  it('requires a nickname and school name', async () => {
    const errors = await validate(
      Object.assign(new RegisterDto(), {
        email: 'reviewee@example.test',
        fullName: 'Reviewee Example',
        password: 'password123',
      }),
    );

    expect(errors.map(({ property }) => property)).toEqual(
      expect.arrayContaining(['nickname', 'schoolName']),
    );
  });

  it('rejects whitespace-only nickname and school values', async () => {
    const errors = await validate(
      Object.assign(new RegisterDto(), {
        email: 'reviewee@example.test',
        fullName: 'Reviewee Example',
        nickname: '  ',
        schoolName: '  ',
        password: 'password123',
      }),
    );

    expect(errors.map(({ property }) => property)).toEqual(
      expect.arrayContaining(['nickname', 'schoolName']),
    );
  });
});
