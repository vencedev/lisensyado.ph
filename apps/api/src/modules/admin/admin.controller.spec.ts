import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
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
        {
          user: { id: 'u1', email: 'a@b.com', fullName: 'A', role: 'admin' },
        } as never,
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
        {
          user: { id: 'u1', email: 'a@b.com', fullName: 'A', role: 'admin' },
        } as never,
        'u2',
        { role: 'reviewee' },
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('bans an account and revokes its sessions', async () => {
    const updatedUser = { id: 'u2', isActive: false };
    const usersService = {
      updateActiveStatus: vi.fn().mockResolvedValue(updatedUser),
    };
    const authService = {
      revokeUserSessions: vi.fn().mockResolvedValue(undefined),
    };
    const controller = new AdminController(
      usersService as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      null,
      undefined,
      undefined,
      authService as never,
    );

    await expect(
      controller.updateUserStatus({ user: { id: 'admin-1' } } as never, 'u2', {
        isActive: false,
      }),
    ).resolves.toEqual(updatedUser);
    expect(usersService.updateActiveStatus).toHaveBeenCalledWith('u2', false);
    expect(authService.revokeUserSessions).toHaveBeenCalledWith('u2');
  });

  it('prevents an admin from banning their own account', async () => {
    const usersService = { updateActiveStatus: vi.fn() };
    const controller = new AdminController(
      usersService as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      null,
    );

    await expect(
      controller.updateUserStatus(
        { user: { id: 'admin-1' } } as never,
        'admin-1',
        { isActive: false },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(usersService.updateActiveStatus).not.toHaveBeenCalled();
  });

  it('permanently deletes the account after revoking sessions and removing images', async () => {
    const calls: string[] = [];
    const usersService = {
      findById: vi.fn().mockResolvedValue({ id: 'u2' }),
      deleteAccountAvatar: vi.fn(async () => {
        calls.push('avatar');
      }),
      deleteAccount: vi.fn(async () => {
        calls.push('account');
      }),
    };
    const authService = {
      revokeUserSessions: vi.fn(async () => {
        calls.push('sessions');
      }),
    };
    const paymentsService = {
      deleteAccountProofImages: vi.fn(async () => {
        calls.push('proof-images');
      }),
    };
    const timeSessionService = {
      clearRuntimeStateForAccountDeletion: vi.fn(async () => {
        calls.push('study-session-cache');
      }),
    };
    const controller = new AdminController(
      usersService as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      null,
      undefined,
      undefined,
      authService as never,
      paymentsService as never,
      timeSessionService as never,
    );

    await expect(
      controller.deleteUserAccount({ user: { id: 'admin-1' } } as never, 'u2'),
    ).resolves.toBeUndefined();
    expect(calls).toEqual([
      'sessions',
      'study-session-cache',
      'proof-images',
      'avatar',
      'account',
    ]);
    expect(authService.revokeUserSessions).toHaveBeenCalledWith('u2');
    expect(paymentsService.deleteAccountProofImages).toHaveBeenCalledWith('u2');
    expect(usersService.deleteAccount).toHaveBeenCalledWith('u2');
  });

  it('prevents an admin from deleting their own account', async () => {
    const usersService = { findById: vi.fn() };
    const controller = new AdminController(
      usersService as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      null,
      undefined,
      undefined,
      { revokeUserSessions: vi.fn() } as never,
      { deleteAccountProofImages: vi.fn() } as never,
      { clearRuntimeStateForAccountDeletion: vi.fn() } as never,
    );

    await expect(
      controller.deleteUserAccount(
        { user: { id: 'admin-1' } } as never,
        'admin-1',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(usersService.findById).not.toHaveBeenCalled();
  });

  it('does not revoke sessions when the target account is missing', async () => {
    const usersService = { findById: vi.fn().mockResolvedValue(null) };
    const authService = { revokeUserSessions: vi.fn() };
    const paymentsService = { deleteAccountProofImages: vi.fn() };
    const timeSessionService = { clearRuntimeStateForAccountDeletion: vi.fn() };
    const controller = new AdminController(
      usersService as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      null,
      undefined,
      undefined,
      authService as never,
      paymentsService as never,
      timeSessionService as never,
    );

    await expect(
      controller.deleteUserAccount(
        { user: { id: 'admin-1' } } as never,
        'missing-user',
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(authService.revokeUserSessions).not.toHaveBeenCalled();
  });

  it('revokes all active Subscriptions for a user', async () => {
    const usersService = {
      findById: vi.fn().mockResolvedValue({ id: 'u2' }),
    };
    const paymentsService = {
      revokeActiveSubscriptionsForUser: vi.fn().mockResolvedValue(2),
    };
    const controller = new AdminController(
      usersService as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      null,
      undefined,
      undefined,
      undefined,
      paymentsService as never,
    );

    await expect(controller.revokeUserSubscriptions('u2')).resolves.toEqual({
      userId: 'u2',
      revokedCount: 2,
    });
    expect(
      paymentsService.revokeActiveSubscriptionsForUser,
    ).toHaveBeenCalledWith('u2');
  });

  it('grants a plan to a Reviewee', async () => {
    const usersService = {
      findById: vi.fn().mockResolvedValue({ id: 'u2', role: 'reviewee' }),
    };
    const paymentsService = {
      grantSubscriptionToUser: vi.fn().mockResolvedValue(undefined),
    };
    const controller = new AdminController(
      usersService as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      null,
      undefined,
      undefined,
      undefined,
      paymentsService as never,
    );

    await expect(
      controller.grantUserSubscription('u2', { planId: 'plan-1' }),
    ).resolves.toBeUndefined();
    expect(paymentsService.grantSubscriptionToUser).toHaveBeenCalledWith(
      'u2',
      'plan-1',
    );
  });

  it('does not grant a plan to a non-Reviewee account', async () => {
    const usersService = {
      findById: vi.fn().mockResolvedValue({ id: 'u2', role: 'admin' }),
    };
    const paymentsService = { grantSubscriptionToUser: vi.fn() };
    const controller = new AdminController(
      usersService as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      null,
      undefined,
      undefined,
      undefined,
      paymentsService as never,
    );

    await expect(
      controller.grantUserSubscription('u2', { planId: 'plan-1' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(paymentsService.grantSubscriptionToUser).not.toHaveBeenCalled();
  });

  it('changes a Reviewee program directly as an Admin', async () => {
    const usersService = {
      findById: vi.fn().mockResolvedValue({ id: 'u2', role: 'reviewee' }),
    };
    const coursesService = {
      adminChangeUserProgram: vi.fn().mockResolvedValue(undefined),
    };
    const controller = new AdminController(
      usersService as never,
      {} as never,
      {} as never,
      coursesService as never,
      {} as never,
      null,
    );

    await expect(
      controller.changeUserProgram(
        { user: { id: 'admin-1' } } as never,
        'u2',
        { programId: 'program-2', targetExamDate: '2027-04-20' },
      ),
    ).resolves.toBeUndefined();
    expect(coursesService.adminChangeUserProgram).toHaveBeenCalledWith(
      'u2',
      'program-2',
      '2027-04-20',
      'admin-1',
    );
  });

  it('does not change the Program for a non-Reviewee account', async () => {
    const usersService = {
      findById: vi.fn().mockResolvedValue({ id: 'u2', role: 'admin' }),
    };
    const coursesService = { adminChangeUserProgram: vi.fn() };
    const controller = new AdminController(
      usersService as never,
      {} as never,
      {} as never,
      coursesService as never,
      {} as never,
      null,
    );

    await expect(
      controller.changeUserProgram(
        { user: { id: 'admin-1' } } as never,
        'u2',
        { programId: 'program-2', targetExamDate: '2027-04-20' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(coursesService.adminChangeUserProgram).not.toHaveBeenCalled();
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
      transaction: vi.fn(async (callback: (tx: object) => Promise<unknown>) =>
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
        transaction: vi.fn(async (callback: (tx: object) => Promise<unknown>) =>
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
        transaction: vi.fn(async (callback: (tx: object) => Promise<unknown>) =>
          callback({}),
        ),
      } as never,
    );

    await expect(
      controller.deleteTopic('program-1', 'subject-1'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(coursesService.deleteSubjectInTransaction).not.toHaveBeenCalled();
  });

  it('delegates getOverviewReport to AdminReportService for admin and staff roles', async () => {
    const report = {
      generatedAt: '2026-12-14T02:00:00.000Z',
      scope: { portalName: 'Admin', isFullAdmin: true },
      summary: { totalReviewees: 5 },
      programs: [],
      payments: { totalRevenuePhp: 1500 },
      support: null,
      activityTrend: [],
    };
    const adminReportService = {
      getOverviewReport: vi.fn().mockResolvedValue(report),
    };
    const staffRole = {
      id: 'role-1',
      name: 'Instructor',
      programScope: 'all',
      programIds: [],
      capabilities: ['content.view'],
      navigationOrder: [],
      navigation: [],
    };
    const authorizationService = {
      getPortalAccess: vi.fn().mockResolvedValue({
        capabilities: ['content.view'],
        staffRoles: [staffRole],
      }),
    };
    const controller = new AdminController(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      null,
      adminReportService as never,
      authorizationService as never,
    );

    await expect(
      controller.getOverviewReport({
        user: { id: 'u1', role: 'admin' },
      } as never),
    ).resolves.toEqual(report);
    expect(adminReportService.getOverviewReport).toHaveBeenCalledWith();

    await controller.getOverviewReport(
      { user: { id: 'u2', role: 'reviewee' } } as never,
      'role-1',
    );
    expect(adminReportService.getOverviewReport).toHaveBeenCalledWith({
      staffRole,
    });

    await expect(
      controller.getOverviewReport(
        { user: { id: 'u2', role: 'reviewee' } } as never,
        'missing-role',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
