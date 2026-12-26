import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import { CAPABILITIES_KEY, RolesGuard } from '../auth/roles.guard.js';
import { CoursesController } from './courses.controller.js';
import {
  buildSubjectTree,
  buildSubjectReorderUpdates,
  CoursesService,
} from './courses.service.js';

function createSubjectDb(selectResults: unknown[][]) {
  let selectCall = 0;
  const db = {
    transaction: (callback: (tx: typeof db) => Promise<unknown>) =>
      callback(db),
    select: () => {
      const result = selectResults[selectCall++] ?? [];
      const builder = {
        from: () => builder,
        where: () => builder,
        for: () => builder,
        limit: () => Promise.resolve(result),
        orderBy: () => Promise.resolve(result),
      };
      return builder;
    },
    insert: () => ({
      values: (values: Record<string, unknown>) => ({
        onConflictDoNothing: () => ({
          returning: () =>
            Promise.resolve(
              selectResults[selectCall++] ?? [{ id: 's1', ...values }],
            ),
        }),
      }),
    }),
  };
  return db;
}

function createUpdateSubjectDb(selectResults: unknown[][]) {
  let selectCall = 0;
  const db = {
    transaction: (callback: (tx: typeof db) => Promise<unknown>) =>
      callback(db),
    select: () => {
      const result = selectResults[selectCall++] ?? [];
      const builder = {
        from: () => builder,
        where: () => builder,
        for: () => builder,
        limit: () => Promise.resolve(result),
      };
      return builder;
    },
    update: () => ({
      set: (values: Record<string, unknown>) => ({
        where: () => ({
          returning: () =>
            Promise.resolve([
              {
                id: 's1',
                programId: 'p1',
                parentId: null,
                sortOrder: 0,
                ...values,
              },
            ]),
        }),
      }),
    }),
  };
  return db;
}

describe('CoursesService', () => {
  it('persists a sibling Topic reorder in the owning Program transaction', async () => {
    const updates: Record<string, unknown>[] = [];
    const queryResults = [
      [{ id: 'program-1' }],
      [{ id: 'parent-topic' }],
      [
        { id: 'topic-a', sortOrder: 0 },
        { id: 'topic-b', sortOrder: 1 },
      ],
    ];
    let selectCall = 0;
    const fakeDb = {
      transaction: (callback: (tx: typeof fakeDb) => Promise<unknown>) =>
        callback(fakeDb),
      select: () => {
        const result = queryResults[selectCall++] ?? [];
        const orderedQuery = {
          for: () => Promise.resolve(result),
        };
        const query = {
          from: () => query,
          where: () => query,
          for: () => query,
          limit: () => Promise.resolve(result),
          orderBy: () => orderedQuery,
        };
        return query;
      },
      update: () => ({
        set: (values: Record<string, unknown>) => ({
          where: () => {
            updates.push(values);
            return Promise.resolve();
          },
        }),
      }),
    };
    const service = new CoursesService(fakeDb as never, {} as never);

    await service.reorderSubjects("program-1", "parent-topic", [
      "topic-b",
      "topic-a",
    ]);

    expect(selectCall).toBe(3);
    expect(updates).toEqual([{ sortOrder: 0 }, { sortOrder: 1 }]);
  });

  it('creates order updates only for the requested current Topic siblings', () => {
    expect(
      buildSubjectReorderUpdates(
        [
          { id: 'topic-a', sortOrder: 0 },
          { id: 'topic-b', sortOrder: 1 },
        ],
        ['topic-b', 'topic-a'],
      ),
    ).toEqual([
      { id: 'topic-b', sortOrder: 0 },
      { id: 'topic-a', sortOrder: 1 },
    ]);
  });

  it('rejects stale Topic sibling lists', () => {
    expect(() =>
      buildSubjectReorderUpdates(
        [
          { id: 'topic-a', sortOrder: 0 },
          { id: 'topic-b', sortOrder: 1 },
        ],
        ['topic-b'],
      ),
    ).toThrow(ConflictException);
  });

  it('creates a Subject with normalized code and appended sort order', async () => {
    const fakeDb = createSubjectDb([
      [{ id: 'p1' }],
      [{ sortOrder: 0 }, { sortOrder: 2 }],
    ]);
    const service = new CoursesService(fakeDb as never, {} as never);

    await expect(
      service.createSubject('p1', {
        code: ' sec2 ',
        name: ' Advanced Structures ',
        description: ' Structural engineering topics. ',
      }),
    ).resolves.toMatchObject({
      id: 's1',
      programId: 'p1',
      code: 'SEC2',
      name: 'Advanced Structures',
      description: 'Structural engineering topics.',
      sortOrder: 3,
    });
  });

  it('rejects duplicate Subject codes and unknown Programs', async () => {
    const fakeDb = createSubjectDb([
      [{ id: 'p1' }],
      [{ sortOrder: 0 }],
      [],
      [],
    ]);
    const service = new CoursesService(fakeDb as never, {} as never);

    await expect(
      service.createSubject('p1', {
        code: 'SEC',
        name: 'Structures',
        description: 'Structural topics.',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      service.createSubject('missing-program', {
        code: 'SEC',
        name: 'Structures',
        description: 'Structural topics.',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('creates a child Topic only under a parent in the same Program', async () => {
    const fakeDb = createSubjectDb([
      [{ id: 'p1' }],
      [{ id: 'parent-1' }],
      [{ sortOrder: 0 }],
    ]);
    const service = new CoursesService(fakeDb as never, {} as never);

    await expect(
      service.createSubject('p1', {
        parentId: 'parent-1',
        code: 'SEC-1',
        name: 'Beam Design',
        description: 'Child Topic',
      }),
    ).resolves.toMatchObject({
      parentId: 'parent-1',
      code: 'SEC-1',
    });

    const invalidParentDb = createSubjectDb([[{ id: 'p1' }], []]);
    const invalidParentService = new CoursesService(
      invalidParentDb as never,
      {} as never,
    );
    await expect(
      invalidParentService.createSubject('p1', {
        parentId: 'other-program-topic',
        code: 'SEC-2',
        name: 'Other',
        description: 'Invalid parent',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('updates Topic details and rejects duplicate codes', async () => {
    const fakeDb = createUpdateSubjectDb([[{ id: 'p1' }], [{ id: 's1' }], []]);
    const service = new CoursesService(fakeDb as never, {} as never);

    await expect(
      service.updateSubject('p1', 's1', {
        code: ' sec2 ',
        name: ' Advanced Structures ',
        description: ' Structural engineering topics. ',
      }),
    ).resolves.toMatchObject({
      id: 's1',
      programId: 'p1',
      code: 'SEC2',
      name: 'Advanced Structures',
      description: 'Structural engineering topics.',
    });

    const duplicateCodeDb = createUpdateSubjectDb([
      [{ id: 'p1' }],
      [{ id: 's1' }],
      [{ id: 's2' }],
    ]);
    const duplicateCodeService = new CoursesService(
      duplicateCodeDb as never,
      {} as never,
    );
    await expect(
      duplicateCodeService.updateSubject('p1', 's1', {
        code: 'SEC2',
        name: 'Advanced Structures',
        description: 'Structural engineering topics.',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('builds a tree from nested Subject parent IDs', () => {
    const tree = buildSubjectTree([
      {
        id: 'root',
        parentId: null,
        code: 'CE',
        name: 'Civil Engineering',
        description: '',
        sortOrder: 0,
      },
      {
        id: 'child',
        parentId: 'root',
        code: 'STR',
        name: 'Structures',
        description: '',
        sortOrder: 1,
      },
      {
        id: 'leaf',
        parentId: 'child',
        code: 'BEAM',
        name: 'Beam Design',
        description: '',
        sortOrder: 2,
      },
    ]);

    expect(tree).toMatchObject([
      {
        id: 'root',
        children: [{ id: 'child', children: [{ id: 'leaf', children: [] }] }],
      },
    ]);
  });

  it('prevents deletion when a Subject still has child Topics', async () => {
    const makeTransaction = (hasChild: boolean) => {
      const builder = {
        from: () => builder,
        where: () => builder,
        limit: () => Promise.resolve(hasChild ? [{ id: 'child-topic' }] : []),
      };
      return { select: () => builder };
    };
    const service = new CoursesService(null, {} as never);

    await expect(
      service.assertSubjectHasNoChildren(
        makeTransaction(false) as never,
        'program-1',
        'subject-1',
      ),
    ).resolves.toBeUndefined();
    await expect(
      service.assertSubjectHasNoChildren(
        makeTransaction(true) as never,
        'program-1',
        'subject-1',
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('restricts Subject creation and updates to authorized capability holders', async () => {
    const guard = new RolesGuard(new Reflector(), {
      hasAllCapabilities: async () => false,
      hasAnyCapability: async () => false,
    } as never);
    const createContext = {
      getHandler: () => CoursesController.prototype.createSubject,
      getClass: () => CoursesController,
      switchToHttp: () => ({
        getRequest: () => ({ user: { role: 'reviewee' } }),
      }),
    } as never;
    const updateContext = {
      getHandler: () => CoursesController.prototype.updateSubject,
      getClass: () => CoursesController,
      switchToHttp: () => ({
        getRequest: () => ({ user: { role: 'reviewee' } }),
      }),
    } as never;

    expect(
      new Reflector().get<string[]>(
        CAPABILITIES_KEY,
        CoursesController.prototype.createSubject,
      ),
    ).toEqual(['courses.manage_topics']);
    expect(
      new Reflector().get<string[]>(
        CAPABILITIES_KEY,
        CoursesController.prototype.updateSubject,
      ),
    ).toEqual(['courses.manage_topics']);
    await expect(guard.canActivate(createContext)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(guard.canActivate(updateContext)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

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

  it('replaces a Reviewee program and supersedes pending change requests', async () => {
    const insertedRegistrations: Record<string, unknown>[] = [];
    const updates: Array<{ table: unknown; values: Record<string, unknown> }> =
      [];
    let selectCall = 0;
    const fakeTx = {
      select: () => {
        const result =
          selectCall++ === 0
            ? [{ role: 'reviewee' }]
            : [{ id: 'program-2' }];
        const builder = {
          from: () => builder,
          where: () => builder,
          for: () => builder,
          limit: () => Promise.resolve(result),
        };
        return builder;
      },
      delete: () => ({
        where: () => Promise.resolve(),
      }),
      insert: () => ({
        values: (values: Record<string, unknown>) => {
          insertedRegistrations.push(values);
          return Promise.resolve();
        },
      }),
      update: (table: unknown) => ({
        set: (values: Record<string, unknown>) => {
          updates.push({ table, values });
          return { where: () => Promise.resolve() };
        },
      }),
    };
    const fakeDb = {
      transaction: (callback: (tx: typeof fakeTx) => Promise<void>) =>
        callback(fakeTx),
    };
    const scheduleStudyPlanRefresh = vi.fn().mockResolvedValue(undefined);
    const service = new CoursesService(
      fakeDb as never,
      {} as never,
      { scheduleStudyPlanRefresh } as never,
    );

    await service.adminChangeUserProgram(
      'user-1',
      'program-2',
      '2027-04-20',
      'admin-1',
    );

    expect(insertedRegistrations).toEqual([
      { userId: 'user-1', programId: 'program-2' },
    ]);
    expect(updates).toEqual(
      expect.arrayContaining([
        {
          table: expect.anything(),
          values: expect.objectContaining({
            status: 'rejected',
            decidedByUserId: 'admin-1',
            rejectionReason: 'Superseded by an Admin program change.',
          }),
        },
        {
          table: expect.anything(),
          values: { targetExamDate: '2027-04-20' },
        },
      ]),
    );
    expect(scheduleStudyPlanRefresh).toHaveBeenCalledWith(
      'user-1',
      'program-2',
    );
  });
});
