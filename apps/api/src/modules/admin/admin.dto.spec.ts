import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { UpdateUserRoleDto } from './admin.dto.js';

describe('UpdateUserRoleDto', () => {
  it.each(['admin', 'reviewee'])('accepts built-in role %s', async (role) => {
    const input = Object.assign(new UpdateUserRoleDto(), { role });

    expect(await validate(input)).toHaveLength(0);
  });

  it('rejects Instructor as a built-in account role', async () => {
    const input = Object.assign(new UpdateUserRoleDto(), {
      role: 'instructor',
    });

    expect(await validate(input)).not.toHaveLength(0);
  });
});
