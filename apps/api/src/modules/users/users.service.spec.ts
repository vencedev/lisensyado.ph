import { BadRequestException, NotFoundException } from '@nestjs/common';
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
