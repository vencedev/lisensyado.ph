import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { CreateStaffRoleDto } from './staff-roles.dto.js';

describe('CreateStaffRoleDto', () => {
  it.each(['Admin', 'Reviewee'])(
    'rejects the built-in role name %s',
    async (name) => {
      const input = Object.assign(new CreateStaffRoleDto(), {
        name,
        programScope: 'all',
        programIds: [],
      });

      expect(await validate(input)).not.toHaveLength(0);
    },
  );

  it('allows Instructor as an Admin-managed Staff Role', async () => {
    const input = Object.assign(new CreateStaffRoleDto(), {
      name: 'Instructor',
      description: 'Engineer',
      programScope: 'all',
      programIds: [],
    });

    expect(await validate(input)).toHaveLength(0);
  });

  it('accepts a role limited to explicitly selected Programs', async () => {
    const input = Object.assign(new CreateStaffRoleDto(), {
      name: 'Moderator',
      programScope: 'selected',
      programIds: ['d9428888-122b-4b13-9a9b-123456789abc'],
    });

    expect(await validate(input)).toHaveLength(0);
  });
});
