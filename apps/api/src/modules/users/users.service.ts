import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { StorageService } from '../../common/storage.service.js';
import { matchesImageSignature } from '../../common/image-upload.js';
import {
  resolveEffectivePresenceStatus,
  type PresenceMode,
} from '../../common/presence.js';
import { DRIZZLE_DB } from '../../db/db.module.js';
import type { Database } from '../../db/index.js';
import { QueuesService } from '../../infra/redis/queues.service.js';
import { users } from '../../db/schema.js';
import {
  MAX_PROFILE_IMAGE_BYTES,
  PROFILE_IMAGE_EXTENSION,
} from './users.constants.js';

export type UserSummary = {
  id: string;
  email: string;
  fullName: string;
  nickname: string | null;
  role: string;
  targetExamDate: string | null;
};

export type AdminUserSummary = UserSummary & {
  allowMultipleSessions: boolean;
  isActive: boolean;
};

export type PublicUser = UserSummary & {
  schoolName: string | null;
  avatarUrl: string | null;
};

export type UserRecord = UserSummary & {
  passwordHash: string | null;
  isActive: boolean;
};

export type LeaderboardProfile = {
  id: string;
  displayName: string;
  avatarUrl: string | null;
};

type ProfileRow = UserSummary & {
  schoolName: string | null;
  avatarObjectKey: string | null;
};

const PROFILE_IMAGE_PREFIX = 'profile-images/';

@Injectable()
export class UsersService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database | null,
    private readonly storage: StorageService,
    @Optional() private readonly queuesService?: QueuesService,
  ) {}

  private requireDb(): Database {
    if (!this.db) {
      throw new ServiceUnavailableException('Database is not configured');
    }
    return this.db;
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    const [row] = await this.requireDb()
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        nickname: users.nickname,
        role: users.role,
        targetExamDate: users.targetExamDate,
        passwordHash: users.passwordHash,
        isActive: users.isActive,
      })
      .from(users)
      .where(eq(users.email, email.toLowerCase()))
      .limit(1);
    return row ?? null;
  }

  async findById(id: string): Promise<UserSummary | null> {
    const [row] = await this.requireDb()
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        nickname: users.nickname,
        role: users.role,
        targetExamDate: users.targetExamDate,
      })
      .from(users)
      .where(eq(users.id, id))
      .limit(1);
    return row ?? null;
  }

  async findActiveById(id: string): Promise<UserSummary | null> {
    const [row] = await this.requireDb()
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        nickname: users.nickname,
        role: users.role,
        targetExamDate: users.targetExamDate,
      })
      .from(users)
      .where(and(eq(users.id, id), eq(users.isActive, true)))
      .limit(1);
    return row ?? null;
  }

  async getProfileById(id: string): Promise<PublicUser | null> {
    const [row] = await this.requireDb()
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        nickname: users.nickname,
        schoolName: users.schoolName,
        role: users.role,
        targetExamDate: users.targetExamDate,
        avatarObjectKey: users.avatarObjectKey,
      })
      .from(users)
      .where(eq(users.id, id))
      .limit(1);
    return row ? this.toPublicUser(row) : null;
  }

  async createUser(input: {
    email: string;
    fullName: string;
    nickname?: string | null;
    schoolName?: string | null;
    passwordHash: string | null;
    role?: 'reviewee' | 'admin';
  }): Promise<UserSummary> {
    const [created] = await this.requireDb()
      .insert(users)
      .values({
        email: input.email.toLowerCase(),
        fullName: input.fullName,
        nickname: input.nickname,
        schoolName: input.schoolName,
        passwordHash: input.passwordHash,
        role: input.role ?? 'reviewee',
      })
      .returning({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        nickname: users.nickname,
        role: users.role,
        targetExamDate: users.targetExamDate,
      });
    return created;
  }

  async listUsers(): Promise<AdminUserSummary[]> {
    return this.requireDb()
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        nickname: users.nickname,
        role: users.role,
        targetExamDate: users.targetExamDate,
        allowMultipleSessions: users.allowMultipleSessions,
        isActive: users.isActive,
      })
      .from(users)
      .orderBy(asc(users.createdAt));
  }

  async updateMultipleSessionLogin(
    userIds: string[],
    allowMultipleSessions: boolean,
  ): Promise<AdminUserSummary[]> {
    if (userIds.length === 0) {
      throw new BadRequestException('Select at least one user');
    }

    return this.requireDb().transaction(async (tx) => {
      const updated = await tx
        .update(users)
        .set({ allowMultipleSessions })
        .where(inArray(users.id, userIds))
        .returning({
          id: users.id,
          email: users.email,
          fullName: users.fullName,
          nickname: users.nickname,
          role: users.role,
          targetExamDate: users.targetExamDate,
          allowMultipleSessions: users.allowMultipleSessions,
          isActive: users.isActive,
        });
      if (updated.length !== userIds.length) {
        throw new NotFoundException('One or more users were not found');
      }
      return updated;
    });
  }

  async listLeaderboardProfiles(
    userIds: string[],
  ): Promise<LeaderboardProfile[]> {
    if (userIds.length === 0) return [];
    const rows = await this.requireDb()
      .select({
        id: users.id,
        fullName: users.fullName,
        nickname: users.nickname,
        avatarObjectKey: users.avatarObjectKey,
      })
      .from(users)
      .where(
        and(
          inArray(users.id, userIds),
          eq(users.role, 'reviewee'),
          eq(users.isActive, true),
        ),
      );
    return Promise.all(
      rows.map(async (user) => ({
        id: user.id,
        displayName: user.nickname?.trim() || user.fullName,
        avatarUrl: user.avatarObjectKey
          ? await this.storage.createPresignedDownloadUrl(
              user.avatarObjectKey,
              3600,
            )
          : null,
      })),
    );
  }

  async setTargetExamDate(
    userId: string,
    targetExamDate: string,
  ): Promise<void> {
    const existing = await this.findById(userId);
    await this.requireDb()
      .update(users)
      .set({ targetExamDate })
      .where(eq(users.id, userId));
    if (existing && existing.targetExamDate !== targetExamDate) {
      await this.queuesService?.scheduleStudyPlanRefresh(userId);
    }
  }

  async updateProfile(
    userId: string,
    input: {
      fullName: string;
      nickname?: string | null;
      targetExamDate: string;
    },
  ): Promise<PublicUser> {
    const fullName = input.fullName.trim();
    if (fullName.length < 2) {
      throw new BadRequestException(
        'Account name must be at least 2 characters',
      );
    }

    const nickname = input.nickname?.trim() || null;
    const existing = await this.findById(userId);
    if (!existing) throw new NotFoundException('User profile was not found');
    const examDateChanged = existing.targetExamDate !== input.targetExamDate;
    const [updated] = await this.requireDb()
      .update(users)
      .set({ fullName, nickname, targetExamDate: input.targetExamDate })
      .where(eq(users.id, userId))
      .returning({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        nickname: users.nickname,
        schoolName: users.schoolName,
        role: users.role,
        targetExamDate: users.targetExamDate,
        avatarObjectKey: users.avatarObjectKey,
      });
    if (!updated) throw new NotFoundException('User profile was not found');
    if (examDateChanged) {
      await this.queuesService?.scheduleStudyPlanRefresh(userId);
    }
    return this.toPublicUser(updated);
  }

  async completeOnboardingProfile(
    userId: string,
    input: { nickname: string; schoolName: string },
  ): Promise<PublicUser> {
    const nickname = input.nickname.trim();
    const schoolName = input.schoolName.trim();
    if (!nickname || schoolName.length < 2) {
      throw new BadRequestException(
        'Nickname and school name are required to complete onboarding',
      );
    }

    const [updated] = await this.requireDb()
      .update(users)
      .set({ nickname, schoolName })
      .where(eq(users.id, userId))
      .returning({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        nickname: users.nickname,
        schoolName: users.schoolName,
        role: users.role,
        targetExamDate: users.targetExamDate,
        avatarObjectKey: users.avatarObjectKey,
      });
    if (!updated) throw new NotFoundException('User profile was not found');
    return this.toPublicUser(updated);
  }

  async createProfileImageUploadUrl(
    userId: string,
    contentType: string,
    size: number,
  ): Promise<{ uploadUrl: string; objectKey: string }> {
    const extension = PROFILE_IMAGE_EXTENSION[contentType];
    if (!extension) {
      throw new BadRequestException('Unsupported profile image content type');
    }
    if (!Number.isInteger(size) || size < 1 || size > MAX_PROFILE_IMAGE_BYTES) {
      throw new BadRequestException('Profile image must be 5 MB or smaller');
    }

    const objectKey = `${PROFILE_IMAGE_PREFIX}${userId}/${randomUUID()}.${extension}`;
    const uploadUrl = await this.storage.createPresignedUploadUrl(
      objectKey,
      contentType,
      300,
      size,
    );
    return { uploadUrl, objectKey };
  }

  async setProfileImage(
    userId: string,
    objectKey: string,
  ): Promise<PublicUser> {
    const expectedPrefix = `${PROFILE_IMAGE_PREFIX}${userId}/`;
    if (!objectKey.startsWith(expectedPrefix)) {
      throw new BadRequestException('Invalid profile image object key');
    }

    const metadata = await this.storage.getObjectMetadata(objectKey);
    if (
      !metadata.contentLength ||
      metadata.contentLength > MAX_PROFILE_IMAGE_BYTES ||
      !metadata.contentType ||
      PROFILE_IMAGE_EXTENSION[metadata.contentType] !==
        objectKey.slice(objectKey.lastIndexOf('.') + 1)
    ) {
      throw new BadRequestException('Invalid profile image object');
    }
    if (
      !matchesImageSignature(
        metadata.contentType,
        await this.storage.getObjectPrefix(objectKey),
      )
    ) {
      throw new BadRequestException('Uploaded profile image is invalid');
    }

    const [updated] = await this.requireDb()
      .update(users)
      .set({ avatarObjectKey: objectKey })
      .where(eq(users.id, userId))
      .returning({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        nickname: users.nickname,
        schoolName: users.schoolName,
        role: users.role,
        targetExamDate: users.targetExamDate,
        avatarObjectKey: users.avatarObjectKey,
      });
    if (!updated) throw new NotFoundException('User profile was not found');
    return this.toPublicUser(updated);
  }

  private async toPublicUser(row: ProfileRow): Promise<PublicUser> {
    return {
      id: row.id,
      email: row.email,
      fullName: row.fullName,
      nickname: row.nickname,
      schoolName: row.schoolName,
      role: row.role,
      targetExamDate: row.targetExamDate,
      avatarUrl: row.avatarObjectKey
        ? await this.storage.createPresignedDownloadUrl(
            row.avatarObjectKey,
            3600,
          )
        : null,
    };
  }

  async updateRole(
    userId: string,
    role: 'reviewee' | 'admin',
  ): Promise<AdminUserSummary | null> {
    const [updated] = await this.requireDb()
      .update(users)
      .set({ role })
      .where(eq(users.id, userId))
      .returning({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        nickname: users.nickname,
        role: users.role,
        targetExamDate: users.targetExamDate,
        allowMultipleSessions: users.allowMultipleSessions,
        isActive: users.isActive,
      });
    return updated ?? null;
  }

  async updateActiveStatus(
    userId: string,
    isActive: boolean,
  ): Promise<AdminUserSummary | null> {
    return this.requireDb().transaction(async (tx) => {
      if (!isActive) {
        const activeAdmins = await tx
          .select({ id: users.id })
          .from(users)
          .where(and(eq(users.role, 'admin'), eq(users.isActive, true)))
          .orderBy(asc(users.id))
          .for('update');
        if (activeAdmins.length === 1 && activeAdmins[0]?.id === userId) {
          throw new ConflictException('Cannot ban the last active Admin');
        }
      }

      const [updated] = await tx
        .update(users)
        .set({ isActive })
        .where(eq(users.id, userId))
        .returning({
          id: users.id,
          email: users.email,
          fullName: users.fullName,
          nickname: users.nickname,
          role: users.role,
          targetExamDate: users.targetExamDate,
          allowMultipleSessions: users.allowMultipleSessions,
          isActive: users.isActive,
        });
      return updated ?? null;
    });
  }

  async deleteAccountAvatar(userId: string): Promise<void> {
    const [user] = await this.requireDb()
      .select({ avatarObjectKey: users.avatarObjectKey })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    const profilePrefix = `${PROFILE_IMAGE_PREFIX}${userId}/`;
    if (
      user.avatarObjectKey &&
      !user.avatarObjectKey.startsWith(profilePrefix)
    ) {
      await this.storage.deleteObject(user.avatarObjectKey);
    }
    await this.storage.deleteObjectsWithPrefix(profilePrefix);
  }

  async deleteAccount(userId: string): Promise<void> {
    await this.requireDb().transaction(async (tx) => {
      const activeAdmins = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.role, 'admin'), eq(users.isActive, true)))
        .orderBy(asc(users.id))
        .for('update');
      const [user] = await tx
        .select({
          id: users.id,
          role: users.role,
          isActive: users.isActive,
        })
        .from(users)
        .where(eq(users.id, userId))
        .for('update')
        .limit(1);
      if (!user) {
        throw new NotFoundException('User not found');
      }
      if (user.role === 'admin' && user.isActive && activeAdmins.length <= 1) {
        throw new ConflictException(
          'Cannot permanently delete the last active Admin',
        );
      }
      await tx.delete(users).where(eq(users.id, userId));
    });
  }

  async listAllActiveRevieweeIds(): Promise<string[]> {
    const rows = await this.requireDb()
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, 'reviewee'), eq(users.isActive, true)));
    return rows.map((row) => row.id);
  }

  async getRevieweeStats(since30d: Date): Promise<{
    totalReviewees: number;
    newRevieweesLast30Days: number;
    newRevieweesByMonth: Record<string, number>;
  }> {
    const rows = await this.requireDb()
      .select({
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.role, 'reviewee'));

    let newRevieweesLast30Days = 0;
    const newRevieweesByMonth: Record<string, number> = {};

    for (const row of rows) {
      if (row.createdAt >= since30d) {
        newRevieweesLast30Days += 1;
      }
      const monthKey = row.createdAt
        .toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
        .slice(0, 7);
      newRevieweesByMonth[monthKey] = (newRevieweesByMonth[monthKey] ?? 0) + 1;
    }

    return {
      totalReviewees: rows.length,
      newRevieweesLast30Days,
      newRevieweesByMonth,
    };
  }

  async getPresence(userId: string): Promise<{
    mode: PresenceMode;
    effectiveStatus: PresenceMode;
    lastActiveAt: string | null;
  }> {
    const [row] = await this.requireDb()
      .select({
        presenceMode: users.presenceMode,
        lastActiveAt: users.lastActiveAt,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!row) {
      throw new NotFoundException('User not found');
    }

    const mode =
      row.presenceMode === 'focus' ||
      row.presenceMode === 'break' ||
      row.presenceMode === 'offline'
        ? row.presenceMode
        : 'online';

    return {
      mode,
      effectiveStatus: resolveEffectivePresenceStatus(mode, row.lastActiveAt),
      lastActiveAt: row.lastActiveAt ? row.lastActiveAt.toISOString() : null,
    };
  }

  async updatePresence(
    userId: string,
    mode?: PresenceMode,
  ): Promise<{
    mode: PresenceMode;
    effectiveStatus: PresenceMode;
    lastActiveAt: string | null;
  }> {
    const now = new Date();
    const [updated] = await this.requireDb()
      .update(users)
      .set({
        lastActiveAt: now,
        ...(mode ? { presenceMode: mode } : {}),
      })
      .where(eq(users.id, userId))
      .returning({
        presenceMode: users.presenceMode,
        lastActiveAt: users.lastActiveAt,
      });

    if (!updated) {
      throw new NotFoundException('User not found');
    }

    const resolvedMode =
      updated.presenceMode === 'focus' ||
      updated.presenceMode === 'break' ||
      updated.presenceMode === 'offline'
        ? updated.presenceMode
        : 'online';

    return {
      mode: resolvedMode,
      effectiveStatus: resolveEffectivePresenceStatus(
        resolvedMode,
        updated.lastActiveAt,
      ),
      lastActiveAt: updated.lastActiveAt
        ? updated.lastActiveAt.toISOString()
        : null,
    };
  }
}
