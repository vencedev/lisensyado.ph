import { describe, expect, it } from 'vitest';
import { AuthorizationService } from './authorization.service.js';

describe('AuthorizationService', () => {
  it('unions current capabilities across active Staff Roles without duplicates', async () => {
    const query = {
      from() {
        return this;
      },
      innerJoin() {
        return this;
      },
      where: async () => [
        { key: 'users.view' },
        { key: 'payments.view_proofs' },
        { key: 'users.view' },
      ],
    };
    const service = new AuthorizationService({ select: () => query } as never);

    await expect(
      service.getEffectiveCapabilities('user-1', 'reviewee'),
    ).resolves.toEqual(['users.view', 'payments.view_proofs']);
    await expect(
      service.hasAllCapabilities('user-1', 'reviewee', [
        'users.view',
        'payments.view_proofs',
      ]),
    ).resolves.toBe(true);
    await expect(
      service.hasAllCapabilities('user-1', 'reviewee', [
        'users.view',
        'payments.review_proofs',
      ]),
    ).resolves.toBe(false);
  });

  it('grants Admin every catalog capability without a role lookup', async () => {
    const service = new AuthorizationService(null);

    await expect(
      service.hasAllCapabilities('admin-1', 'admin', ['users.view']),
    ).resolves.toBe(true);
    await expect(
      service.hasAnyCapability('admin-1', 'admin', ['support.reply']),
    ).resolves.toBe(true);
  });

  it('includes each Staff Role Program scope in portal access', async () => {
    const roleId = '9f2d13d8-1729-4c39-9a9b-0b2f3ee22d6a';
    const programId = 'd9428888-122b-4b13-9a9b-123456789abc';
    let selectCount = 0;
    const roleQuery = {
      from() {
        return this;
      },
      leftJoin() {
        return this;
      },
      where() {
        return this;
      },
      orderBy: async () => [
        {
          id: roleId,
          name: 'Instructor',
          programScope: 'selected',
          capability: 'content.manage',
          navigationOrder: [],
        },
      ],
    };
    const programQuery = {
      from() {
        return this;
      },
      where: async () => [{ roleId, programId }],
    };
    const service = new AuthorizationService({
      select: () =>
        selectCount++ === 0 ? roleQuery : programQuery,
    } as never);

    await expect(
      service.getPortalAccess('admin-1', 'admin'),
    ).resolves.toMatchObject({
      staffRoles: [
        {
          id: roleId,
          name: 'Instructor',
          programScope: 'selected',
          programIds: [programId],
        },
      ],
    });
  });
});
