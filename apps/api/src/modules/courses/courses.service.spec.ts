import { NotFoundException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { CoursesService } from './courses.service.js';

describe('CoursesService', () => {
  it('throws NotFoundException when registering for an unknown program', async () => {
    const fakeDb = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: () => Promise.resolve([]),
          }),
        }),
      }),
    };
    const service = new CoursesService(fakeDb as never, {} as never);

    await expect(
      service.registerForProgram('u1', '00000000-0000-0000-0000-000000000000'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('registers reviewee idempotently for an active program', async () => {
    const createdAt = new Date('2026-12-06T00:00:00Z');
    let selectCall = 0;
    const fakeDb = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: () => {
              selectCall += 1;
              if (selectCall === 1) {
                return Promise.resolve([
                  { id: 'p1', code: 'CE', name: 'Civil Engineering' },
                ]);
              }
              return Promise.resolve([{ createdAt }]);
            },
          }),
        }),
      }),
      insert: () => ({
        values: () => ({
          onConflictDoNothing: () => Promise.resolve(),
        }),
      }),
    };
    const service = new CoursesService(fakeDb as never, {} as never);

    const reg = await service.registerForProgram('u1', 'p1');
    expect(reg).toEqual({
      programId: 'p1',
      code: 'CE',
      name: 'Civil Engineering',
      registeredAt: createdAt.toISOString(),
    });
  });
});
