import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { StorageService } from '../../common/storage.service.js';
import type { Database } from '../../db/index.js';
import { UsersService } from './users.service.js';

function makeExamDateUpdateService(previousDate: string) {
  const existingUser = {
    id: 'user-1',
    email: 'reviewee@example.test',
    fullName: 'Reviewee',
    nickname: null,
    schoolName: null,
    role: 'reviewee',
    targetExamDate: previousDate,
    avatarObjectKey: null,
  };
  const limit = vi.fn().mockResolvedValue([existingUser]);
  const selectWhere = vi.fn().mockReturnValue({ limit });
  const selectFrom = vi.fn().mockReturnValue({ where: selectWhere });
  const select = vi.fn().mockReturnValue({ from: selectFrom });
  const returning = vi
    .fn()
    .mockResolvedValue([{ ...existingUser, targetExamDate: '2027-06-10' }]);
  const updateWhere = vi.fn().mockReturnValue({ returning });
  const set = vi.fn().mockReturnValue({ where: updateWhere });
  const update = vi.fn().mockReturnValue({ set });
  const scheduleStudyPlanRefresh = vi.fn().mockResolvedValue(undefined);
  const db = { select, update } as unknown as Database;
  const queues = { scheduleStudyPlanRefresh };
  const service = new UsersService(db, {} as StorageService, queues as never);
  return { service, scheduleStudyPlanRefresh };
}

describe('UsersService profile images', () => {
  it('returns temporary image URLs for leaderboard profiles with avatars', async () => {
    const where = vi.fn().mockResolvedValue([
      {
        id: 'user-1',
        fullName: 'Bhea Example',
        nickname: 'Bhea',
        avatarObjectKey: 'profile-images/user-1/avatar.png',
      },
      {
        id: 'user-2',
        fullName: 'Alex Example',
        nickname: null,
        avatarObjectKey: null,
      },
    ]);
    const db = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({ where }),
      }),
    } as unknown as Database;
    const createPresignedDownloadUrl = vi
      .fn()
      .mockResolvedValue('https://images.test/bhea.png');
    const storage = { createPresignedDownloadUrl } as unknown as StorageService;
    const service = new UsersService(db, storage);

    await expect(
      service.listLeaderboardProfiles(['user-1', 'user-2']),
    ).resolves.toEqual([
      {
        id: 'user-1',
        displayName: 'Bhea',
        avatarUrl: 'https://images.test/bhea.png',
      },
      { id: 'user-2', displayName: 'Alex Example', avatarUrl: null },
    ]);
    expect(createPresignedDownloadUrl).toHaveBeenCalledOnce();
    expect(createPresignedDownloadUrl).toHaveBeenCalledWith(
      'profile-images/user-1/avatar.png',
      3600,
    );
  });

  it('only creates upload URLs for supported image types and bounded sizes', async () => {
    const createPresignedUploadUrl = vi
      .fn()
      .mockResolvedValue('https://upload.test');
    const storage = {
      createPresignedUploadUrl,
    } as unknown as StorageService;
    const service = new UsersService(null, storage);

    await expect(
      service.createProfileImageUploadUrl('user-1', 'application/pdf', 100),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.createProfileImageUploadUrl(
        'user-1',
        'image/png',
        5 * 1024 * 1024 + 1,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(createPresignedUploadUrl).not.toHaveBeenCalled();

    await service.createProfileImageUploadUrl('user-1', 'image/png', 1024);
    expect(createPresignedUploadUrl).toHaveBeenCalledWith(
      expect.stringMatching(/^profile-images\/user-1\/[\w-]+\.png$/),
      'image/png',
      300,
      1024,
    );
  });

  it('rejects profile images outside the signed-in user namespace', async () => {
    const getObjectMetadata = vi.fn();
    const storage = {
      getObjectMetadata,
    } as unknown as StorageService;
    const service = new UsersService(null, storage);

    await expect(
      service.setProfileImage('user-1', 'profile-images/user-2/avatar.png'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(getObjectMetadata).not.toHaveBeenCalled();
  });

  it('validates uploaded object metadata before saving an avatar', async () => {
    const storage = {
      getObjectMetadata: vi.fn().mockResolvedValue({
        contentType: 'text/html',
        contentLength: 100,
      }),
    } as unknown as StorageService;
    const service = new UsersService(null, storage);

    await expect(
      service.setProfileImage('user-1', 'profile-images/user-1/avatar.png'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects uploaded avatars whose content does not match the declared image type', async () => {
    const storage = {
      getObjectMetadata: vi.fn().mockResolvedValue({
        contentType: 'image/png',
        contentLength: 100,
      }),
      getObjectPrefix: vi
        .fn()
        .mockResolvedValue(Uint8Array.from([0x00, 0x01, 0x02])),
    } as unknown as StorageService;
    const service = new UsersService(null, storage);

    await expect(
      service.setProfileImage('user-1', 'profile-images/user-1/avatar.png'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('UsersService registration data', () => {
  it('persists nickname and school name when creating an account', async () => {
    const returning = vi.fn().mockResolvedValue([
      {
        id: 'user-1',
        email: 'reviewee@example.test',
        fullName: 'Reviewee Example',
        nickname: 'Reviewee',
        role: 'reviewee',
        targetExamDate: null,
      },
    ]);
    const values = vi.fn().mockReturnValue({ returning });
    const insert = vi.fn().mockReturnValue({ values });
    const service = new UsersService(
      { insert } as unknown as Database,
      {} as StorageService,
    );

    await service.createUser({
      email: 'reviewee@example.test',
      fullName: 'Reviewee Example',
      nickname: 'Reviewee',
      schoolName: 'University of the Philippines - Diliman',
      passwordHash: null,
    });

    expect(values).toHaveBeenCalledWith(
      expect.objectContaining({
        nickname: 'Reviewee',
        schoolName: 'University of the Philippines - Diliman',
      }),
    );
  });

  it('saves required onboarding details and returns the updated profile', async () => {
    const updatedProfile = {
      id: 'user-1',
      email: 'reviewee@example.test',
      fullName: 'Reviewee Example',
      nickname: 'Reviewee',
      schoolName: 'University of the Philippines - Diliman',
      role: 'reviewee',
      targetExamDate: null,
      avatarObjectKey: null,
    };
    const returning = vi.fn().mockResolvedValue([updatedProfile]);
    const where = vi.fn().mockReturnValue({ returning });
    const set = vi.fn().mockReturnValue({ where });
    const update = vi.fn().mockReturnValue({ set });
    const service = new UsersService(
      { update } as unknown as Database,
      {} as StorageService,
    );

    const user = await service.completeOnboardingProfile('user-1', {
      nickname: 'Reviewee',
      schoolName: 'University of the Philippines - Diliman',
    });

    expect(set).toHaveBeenCalledWith({
      nickname: 'Reviewee',
      schoolName: 'University of the Philippines - Diliman',
    });
    expect(user.schoolName).toBe('University of the Philippines - Diliman');
  });
});

describe('UsersService exam date changes', () => {
  it('schedules adaptive plan refresh after a profile exam-date change', async () => {
    const { service, scheduleStudyPlanRefresh } =
      makeExamDateUpdateService('2027-06-01');

    await service.updateProfile('user-1', {
      fullName: 'Reviewee',
      targetExamDate: '2027-06-10',
    });

    expect(scheduleStudyPlanRefresh).toHaveBeenCalledWith('user-1');
  });

  it('schedules adaptive plan refresh after a program exam-date change', async () => {
    const { service, scheduleStudyPlanRefresh } =
      makeExamDateUpdateService('2027-06-01');

    await service.setTargetExamDate('user-1', '2027-06-10');

    expect(scheduleStudyPlanRefresh).toHaveBeenCalledWith('user-1');
  });
});

describe('UsersService multi-device login', () => {
  it('updates the selected users in a transaction', async () => {
    const updatedUsers = [
      { id: 'user-1', allowMultipleSessions: true },
      { id: 'user-2', allowMultipleSessions: true },
    ];
    const returning = vi.fn().mockResolvedValue(updatedUsers);
    const where = vi.fn().mockReturnValue({ returning });
    const set = vi.fn().mockReturnValue({ where });
    const update = vi.fn().mockReturnValue({ set });
    const transaction = vi.fn(
      async (callback: (tx: { update: typeof update }) => Promise<unknown>) =>
        callback({ update }),
    );
    const service = new UsersService(
      { transaction } as unknown as Database,
      {} as StorageService,
    );

    await expect(
      service.updateMultipleSessionLogin(['user-1', 'user-2'], true),
    ).resolves.toEqual(updatedUsers);
    expect(transaction).toHaveBeenCalledOnce();
    expect(set).toHaveBeenCalledWith({ allowMultipleSessions: true });
  });

  it('rejects a bulk update when any selected user does not exist', async () => {
    const returning = vi.fn().mockResolvedValue([]);
    const where = vi.fn().mockReturnValue({ returning });
    const set = vi.fn().mockReturnValue({ where });
    const update = vi.fn().mockReturnValue({ set });
    const transaction = vi.fn(
      async (callback: (tx: { update: typeof update }) => Promise<unknown>) =>
        callback({ update }),
    );
    const service = new UsersService(
      { transaction } as unknown as Database,
      {} as StorageService,
    );

    await expect(
      service.updateMultipleSessionLogin(['missing-user'], false),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('UsersService account deletion', () => {
  function makeDeleteAccountService(
    activeAdmins: { id: string }[],
    target: { id: string; role: string; isActive: boolean }[],
  ) {
    const adminQuery = {
      from: vi.fn(),
      where: vi.fn(),
      orderBy: vi.fn(),
      for: vi.fn().mockResolvedValue(activeAdmins),
    };
    adminQuery.from.mockReturnValue(adminQuery);
    adminQuery.where.mockReturnValue(adminQuery);
    adminQuery.orderBy.mockReturnValue(adminQuery);

    const targetQuery = {
      from: vi.fn(),
      where: vi.fn(),
      for: vi.fn(),
      limit: vi.fn().mockResolvedValue(target),
    };
    targetQuery.from.mockReturnValue(targetQuery);
    targetQuery.where.mockReturnValue(targetQuery);
    targetQuery.for.mockReturnValue(targetQuery);

    const select = vi
      .fn()
      .mockReturnValueOnce(adminQuery)
      .mockReturnValueOnce(targetQuery);
    const deleteWhere = vi.fn().mockResolvedValue([]);
    const deleteRecord = vi.fn().mockReturnValue({ where: deleteWhere });
    const tx = { select, delete: deleteRecord };
    const transaction = vi.fn(
      async (callback: (tx: typeof tx) => Promise<unknown>) => callback(tx),
    );
    const service = new UsersService(
      { transaction } as unknown as Database,
      {} as StorageService,
    );
    return { service, transaction, deleteRecord };
  }

  it('deletes the user in a transaction when another active Admin remains', async () => {
    const { service, transaction, deleteRecord } = makeDeleteAccountService(
      [{ id: 'admin-1' }, { id: 'admin-2' }],
      [{ id: 'admin-1', role: 'admin', isActive: true }],
    );

    await expect(service.deleteAccount('admin-1')).resolves.toBeUndefined();
    expect(transaction).toHaveBeenCalledOnce();
    expect(deleteRecord).toHaveBeenCalledOnce();
  });

  it('prevents permanent deletion of the last active Admin', async () => {
    const { service, deleteRecord } = makeDeleteAccountService(
      [{ id: 'admin-1' }],
      [{ id: 'admin-1', role: 'admin', isActive: true }],
    );

    await expect(service.deleteAccount('admin-1')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(deleteRecord).not.toHaveBeenCalled();
  });

  it('deletes every stored profile image for the User', async () => {
    const limit = vi
      .fn()
      .mockResolvedValue([{ avatarObjectKey: 'profile-images/u1/avatar.png' }]);
    const where = vi.fn().mockReturnValue({ limit });
    const from = vi.fn().mockReturnValue({ where });
    const db = {
      select: vi.fn().mockReturnValue({ from }),
    } as unknown as Database;
    const deleteObject = vi.fn().mockResolvedValue(undefined);
    const deleteObjectsWithPrefix = vi.fn().mockResolvedValue(undefined);
    const service = new UsersService(db, {
      deleteObject,
      deleteObjectsWithPrefix,
    } as unknown as StorageService);

    await service.deleteAccountAvatar('u1');

    expect(deleteObjectsWithPrefix).toHaveBeenCalledWith('profile-images/u1/');
    expect(deleteObject).not.toHaveBeenCalled();
  });
});

describe('UsersService account bans', () => {
  it('updates the account status transactionally', async () => {
    const updatedUser = {
      id: 'user-1',
      email: 'reviewee@example.test',
      fullName: 'Reviewee',
      nickname: null,
      role: 'reviewee',
      targetExamDate: null,
      allowMultipleSessions: false,
      isActive: false,
    };
    const returning = vi.fn().mockResolvedValue([updatedUser]);
    const updateWhere = vi.fn().mockReturnValue({ returning });
    const set = vi.fn().mockReturnValue({ where: updateWhere });
    const update = vi.fn().mockReturnValue({ set });
    const forUpdate = vi
      .fn()
      .mockResolvedValue([{ id: 'admin-1' }, { id: 'admin-2' }]);
    const orderBy = vi.fn().mockReturnValue({ for: forUpdate });
    const selectWhere = vi.fn().mockReturnValue({ orderBy });
    const selectFrom = vi.fn().mockReturnValue({ where: selectWhere });
    const select = vi.fn().mockReturnValue({ from: selectFrom });
    const tx = { select, update };
    const transaction = vi.fn(
      async (callback: (tx: typeof tx) => Promise<unknown>) => callback(tx),
    );
    const service = new UsersService(
      { transaction } as unknown as Database,
      {} as StorageService,
    );

    await expect(service.updateActiveStatus('user-1', false)).resolves.toEqual(
      updatedUser,
    );
    expect(transaction).toHaveBeenCalledOnce();
    expect(set).toHaveBeenCalledWith({ isActive: false });
  });

  it('prevents banning the last active Admin', async () => {
    const update = vi.fn();
    const forUpdate = vi.fn().mockResolvedValue([{ id: 'admin-1' }]);
    const orderBy = vi.fn().mockReturnValue({ for: forUpdate });
    const selectWhere = vi.fn().mockReturnValue({ orderBy });
    const selectFrom = vi.fn().mockReturnValue({ where: selectWhere });
    const select = vi.fn().mockReturnValue({ from: selectFrom });
    const tx = { select, update };
    const transaction = vi.fn(
      async (callback: (tx: typeof tx) => Promise<unknown>) => callback(tx),
    );
    const service = new UsersService(
      { transaction } as unknown as Database,
      {} as StorageService,
    );

    await expect(
      service.updateActiveStatus('admin-1', false),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(update).not.toHaveBeenCalled();
  });
});
