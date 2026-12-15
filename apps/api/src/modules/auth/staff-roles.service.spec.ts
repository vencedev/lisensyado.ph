import {
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { StaffRolesService } from './staff-roles.service.js';

describe('StaffRolesService', () => {
  it('reserves only the Admin and Reviewee built-in role names', async () => {
    const service = new StaffRolesService(null);
    const admin = { id: 'admin-user', role: 'admin' };

    await expect(
      service.createRole(admin, {
        name: ' Admin ',
        programScope: 'all',
        programIds: [],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.createRole(admin, {
        name: 'Reviewee',
        programScope: 'all',
        programIds: [],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.createRole(admin, {
        name: 'Instructor',
        programScope: 'all',
        programIds: [],
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('requires at least one Program for a selected Program scope', async () => {
    const service = new StaffRolesService(null);
    const admin = { id: 'admin-user', role: 'admin' };

    await expect(
      service.createRole(admin, {
        name: 'Moderator',
        programScope: 'selected',
        programIds: [],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.createRole(admin, {
        name: 'Moderator',
        programScope: 'all',
        programIds: ['d9428888-122b-4b13-9a9b-123456789abc'],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('allows only Admin to create and assign Staff Roles', async () => {
    const service = new StaffRolesService(null);
    const reviewee = { id: 'reviewee-user', role: 'reviewee' };

    await expect(
      service.createRole(reviewee, {
        name: 'Moderator',
        programScope: 'all',
        programIds: [],
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.setUserRoles(reviewee, 'target-user', { staffRoleIds: [] }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
