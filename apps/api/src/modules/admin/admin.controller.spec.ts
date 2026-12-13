import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AdminController } from './admin.controller.js';

describe('AdminController', () => {
  it('prevents an admin from demoting themselves', async () => {
    const controller = new AdminController(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      null,
    );
    await expect(
      controller.updateUserRole(
        { user: { id: 'u1', email: 'a@b.com', fullName: 'A', role: 'admin' } } as never,
        'u1',
        { role: 'reviewee' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('throws NotFoundException when updating a missing user', async () => {
    const usersService = { updateRole: vi.fn().mockResolvedValue(null) };
    const controller = new AdminController(
      usersService as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      null,
    );
    await expect(
      controller.updateUserRole(
        { user: { id: 'u1', email: 'a@b.com', fullName: 'A', role: 'admin' } } as never,
        'u2',
        { role: 'instructor' },
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('bulk-updates multi-device login for selected users, including the admin', async () => {
    const users = [
      { id: 'u1', allowMultipleSessions: true },
      { id: 'u2', allowMultipleSessions: true },
    ];
    const usersService = {
      updateMultipleSessionLogin: vi.fn().mockResolvedValue(users),
    };
    const controller = new AdminController(
      usersService as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      null,
    );

    await expect(
      controller.updateMultipleSessionLogin({
        userIds: ['u1', 'u2'],
        allowMultipleSessions: true,
      }),
    ).resolves.toEqual(users);
    expect(usersService.updateMultipleSessionLogin).toHaveBeenCalledWith(
      ['u1', 'u2'],
      true,
    );
  });

  it('checks topic content and deletes it in one transaction', async () => {
    const transaction = {};
    const calls: string[] = [];
    const db = {
      transaction: vi.fn(
        async (callback: (tx: object) => Promise<unknown>) =>
          callback(transaction),
      ),
    };
    const coursesService = {
      lockSubjectForDeletion: vi.fn(async (tx: object) => {
        expect(tx).toBe(transaction);
        calls.push('lock');
      }),
      assertSubjectHasNoChildren: vi.fn(async (tx: object) => {
        expect(tx).toBe(transaction);
        calls.push('check-children');
      }),
      deleteSubjectInTransaction: vi.fn(async (tx: object) => {
        expect(tx).toBe(transaction);
        calls.push('delete');
      }),
    };
    const contentService = {
      assertSubjectHasNoContent: vi.fn(async (tx: object) => {
        expect(tx).toBe(transaction);
        calls.push('check-content');
      }),
    };
    const controller = new AdminController(
      {} as never,
      {} as never,
      {} as never,
      coursesService as never,
      contentService as never,
      db as never,
    );

    await controller.deleteTopic('program-1', 'subject-1');

    expect(calls).toEqual([
      'lock',
      'check-children',
      'check-content',
      'delete',
    ]);
    expect(db.transaction).toHaveBeenCalledOnce();
  });

  it('does not delete a Topic when it contains learning content', async () => {
    const coursesService = {
      lockSubjectForDeletion: vi.fn(),
      assertSubjectHasNoChildren: vi.fn(),
      deleteSubjectInTransaction: vi.fn(),
    };
    const contentService = {
      assertSubjectHasNoContent: vi
        .fn()
        .mockRejectedValue(
          new ConflictException(
            'Remove all lessons, questions, and flashcards before deleting this Topic',
          ),
        ),
    };
    const controller = new AdminController(
      {} as never,
      {} as never,
      {} as never,
      coursesService as never,
      contentService as never,
      {
        transaction: vi.fn(
          async (callback: (tx: object) => Promise<unknown>) =>
            callback({}),
        ),
      } as never,
    );

    await expect(
      controller.deleteTopic('program-1', 'subject-1'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(coursesService.deleteSubjectInTransaction).not.toHaveBeenCalled();
  });

  it('does not delete a Topic while child Topics remain', async () => {
    const coursesService = {
      lockSubjectForDeletion: vi.fn(),
      assertSubjectHasNoChildren: vi
        .fn()
        .mockRejectedValue(
          new ConflictException(
            'Remove child Topics before deleting this Topic',
          ),
        ),
      deleteSubjectInTransaction: vi.fn(),
    };
    const controller = new AdminController(
      {} as never,
      {} as never,
      {} as never,
      coursesService as never,
      { assertSubjectHasNoContent: vi.fn() } as never,
      {
        transaction: vi.fn(
          async (callback: (tx: object) => Promise<unknown>) =>
            callback({}),
        ),
      } as never,
    );

    await expect(
      controller.deleteTopic('program-1', 'subject-1'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(coursesService.deleteSubjectInTransaction).not.toHaveBeenCalled();
  });
});
