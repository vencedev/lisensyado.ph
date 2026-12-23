import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { and, desc, eq, gt, ilike, inArray, isNull, ne, or } from 'drizzle-orm';
import {
  IMAGE_UPLOAD_EXTENSIONS,
  MAX_IMAGE_UPLOAD_BYTES,
  matchesImageSignature,
} from '../../common/image-upload.js';
import { resolveEffectivePresenceStatus } from '../../common/presence.js';
import { StorageService } from '../../common/storage.service.js';
import { DRIZZLE_DB } from '../../db/db.module.js';
import type { Database } from '../../db/index.js';
import {
  chatMessages,
  chatRoomMembers,
  chatRooms,
  users,
} from '../../db/schema.js';
import type {
  ChatImageUploadUrlDto,
  ChatMessageDto,
  ChatRoomDto,
  ChatUnreadSummaryDto,
  ChatUserSummaryDto,
} from './chat.dto.js';

const GLOBAL_ROOM_SLUG = 'global';
const ALLOWED_IMAGE_EXT: Record<string, string> = IMAGE_UPLOAD_EXTENSIONS;

function toDisplayName(user: {
  nickname: string | null;
  fullName: string;
}): string {
  return user.nickname?.trim() || user.fullName.trim() || 'Reviewee';
}

@Injectable()
export class ChatService {
  constructor(
    @Inject(DRIZZLE_DB)
    private readonly db: Database | null,
    private readonly storage: StorageService,
  ) {}

  private requireDb(): Database {
    if (!this.db) {
      throw new ServiceUnavailableException('Database unavailable');
    }
    return this.db;
  }

  private async presignInlineOrNull(
    objectKey: string | null | undefined,
  ): Promise<string | null> {
    if (!objectKey) return null;
    try {
      return await this.storage.createPresignedDownloadUrl(
        objectKey,
        300,
        'inline',
      );
    } catch {
      return null;
    }
  }

  async ensureGlobalRoom(
    userId?: string,
  ): Promise<typeof chatRooms.$inferSelect> {
    const db = this.requireDb();
    let [room] = await db
      .select()
      .from(chatRooms)
      .where(eq(chatRooms.slug, GLOBAL_ROOM_SLUG))
      .limit(1);

    if (!room) {
      await db
        .insert(chatRooms)
        .values({
          kind: 'global',
          slug: GLOBAL_ROOM_SLUG,
          name: 'global',
        })
        .onConflictDoNothing({ target: chatRooms.slug });

      [room] = await db
        .select()
        .from(chatRooms)
        .where(eq(chatRooms.slug, GLOBAL_ROOM_SLUG))
        .limit(1);
      if (!room) {
        throw new ServiceUnavailableException('Unable to initialize global room');
      }
    }

    if (userId) {
      await db
        .insert(chatRoomMembers)
        .values({
          roomId: room.id,
          userId,
          status: 'accepted',
        })
        .onConflictDoNothing();
    }

    return room;
  }

  private async assertRoomAccess(
    roomId: string,
    userId: string,
  ): Promise<{
    room: typeof chatRooms.$inferSelect;
    membership: typeof chatRoomMembers.$inferSelect | null;
  }> {
    const db = this.requireDb();
    const [room] = await db
      .select()
      .from(chatRooms)
      .where(eq(chatRooms.id, roomId))
      .limit(1);
    if (!room) {
      throw new NotFoundException('Chat room not found');
    }

    const [membership] = await db
      .select()
      .from(chatRoomMembers)
      .where(
        and(
          eq(chatRoomMembers.roomId, roomId),
          eq(chatRoomMembers.userId, userId),
        ),
      )
      .limit(1);

    if (room.kind !== 'global') {
      if (!membership || membership.status === 'declined') {
        throw new ForbiddenException('You do not have access to this chat');
      }
    }

    return { room, membership: membership ?? null };
  }

  private async assertCanSend(roomId: string, userId: string): Promise<void> {
    const db = this.requireDb();
    const { room, membership } = await this.assertRoomAccess(roomId, userId);

    if (room.kind === 'global') {
      return;
    }

    if (!membership || membership.status === 'blocked') {
      throw new ForbiddenException('This chat is blocked');
    }

    if (membership.status !== 'accepted') {
      throw new ForbiddenException(
        'Approve the message request before sending messages',
      );
    }

    const allMembers = await db
      .select({
        userId: chatRoomMembers.userId,
        status: chatRoomMembers.status,
      })
      .from(chatRoomMembers)
      .where(eq(chatRoomMembers.roomId, roomId));

    if (room.kind === 'dm') {
      if (allMembers.some((m) => m.status === 'blocked')) {
        throw new ForbiddenException('This chat has been blocked');
      }
      const otherAccepted = allMembers.some(
        (m) => m.userId !== userId && m.status === 'accepted',
      );
      if (!otherAccepted) {
        throw new ForbiddenException(
          'Waiting for the other user to approve your message request',
        );
      }
      return;
    }

    // Group: at least one other member must have accepted
    const anyOtherAccepted = allMembers.some(
      (m) => m.userId !== userId && m.status === 'accepted',
    );
    if (!anyOtherAccepted) {
      throw new ForbiddenException(
        'Waiting for an invited member to approve the group request',
      );
    }
  }

  async listRooms(userId: string): Promise<ChatRoomDto[]> {
    const db = this.requireDb();
    const globalRoom = await this.ensureGlobalRoom(userId);

    const memberships = await db
      .select()
      .from(chatRoomMembers)
      .where(
        and(
          eq(chatRoomMembers.userId, userId),
          ne(chatRoomMembers.status, 'declined'),
          isNull(chatRoomMembers.deletedAt),
        ),
      );

    const membershipByRoomId = new Map(
      memberships.map((m) => [m.roomId, m]),
    );
    const nonGlobalIds = memberships
      .map((m) => m.roomId)
      .filter((id) => id !== globalRoom.id);

    const privateRooms =
      nonGlobalIds.length > 0
        ? await db
            .select()
            .from(chatRooms)
            .where(inArray(chatRooms.id, nonGlobalIds))
            .orderBy(desc(chatRooms.updatedAt))
        : [];

    const allRooms = [globalRoom, ...privateRooms];
    const allRoomIds = allRooms.map((r) => r.id);

    // Fetch all members for private rooms to compute partner, canSend, pending count, inviter name
    const roomMembersRows =
      nonGlobalIds.length > 0
        ? await db
            .select({
              roomId: chatRoomMembers.roomId,
              userId: chatRoomMembers.userId,
              status: chatRoomMembers.status,
              invitedByUserId: chatRoomMembers.invitedByUserId,
              fullName: users.fullName,
              nickname: users.nickname,
              role: users.role,
              avatarObjectKey: users.avatarObjectKey,
              presenceMode: users.presenceMode,
              lastActiveAt: users.lastActiveAt,
            })
            .from(chatRoomMembers)
            .innerJoin(users, eq(chatRoomMembers.userId, users.id))
            .where(inArray(chatRoomMembers.roomId, nonGlobalIds))
        : [];

    const membersByRoomId = new Map<
      string,
      Array<(typeof roomMembersRows)[number]>
    >();
    const userDisplayById = new Map<string, string>();
    for (const row of roomMembersRows) {
      userDisplayById.set(row.userId, toDisplayName(row));
      const list = membersByRoomId.get(row.roomId) ?? [];
      list.push(row);
      membersByRoomId.set(row.roomId, list);
    }

    const partnerByRoomId = new Map<string, ChatUserSummaryDto>();
    for (const room of privateRooms) {
      if (room.kind !== 'dm') continue;
      const other = (membersByRoomId.get(room.id) ?? []).find(
        (m) => m.userId !== userId,
      );
      if (other) {
        partnerByRoomId.set(room.id, {
          id: other.userId,
          displayName: toDisplayName(other),
          role: other.role,
          avatarUrl: await this.presignInlineOrNull(other.avatarObjectKey),
          presenceStatus: resolveEffectivePresenceStatus(
            other.presenceMode,
            other.lastActiveAt,
          ),
        });
      }
    }

    // Fetch recent messages for preview + unread counts
    const latestByRoomId = new Map<
      string,
      { preview: string; createdAt: string }
    >();
    const unreadCountByRoomId = new Map<string, number>();

    if (allRoomIds.length > 0) {
      const recentMsgs = await db
        .select({
          roomId: chatMessages.roomId,
          senderUserId: chatMessages.senderUserId,
          body: chatMessages.body,
          imageObjectKey: chatMessages.imageObjectKey,
          createdAt: chatMessages.createdAt,
        })
        .from(chatMessages)
        .where(inArray(chatMessages.roomId, allRoomIds))
        .orderBy(desc(chatMessages.createdAt))
        .limit(Math.max(100, allRoomIds.length * 20));

      for (const msg of recentMsgs) {
        if (!latestByRoomId.has(msg.roomId)) {
          const text = msg.body.trim();
          const preview = text
            ? text.slice(0, 80)
            : msg.imageObjectKey
              ? 'Sent an image'
              : '';
          latestByRoomId.set(msg.roomId, {
            preview,
            createdAt: msg.createdAt.toISOString(),
          });
        }

        const myMember = membershipByRoomId.get(msg.roomId);
        if (
          myMember &&
          myMember.status === 'accepted' &&
          msg.senderUserId !== userId &&
          msg.createdAt > myMember.lastReadAt
        ) {
          unreadCountByRoomId.set(
            msg.roomId,
            (unreadCountByRoomId.get(msg.roomId) ?? 0) + 1,
          );
        }
      }
    }

    return allRooms.map((room) => {
      const partner = partnerByRoomId.get(room.id) ?? null;
      const latest = latestByRoomId.get(room.id);
      const myMembership = membershipByRoomId.get(room.id);
      const membershipStatus =
        room.kind === 'global'
          ? 'accepted'
          : myMembership?.status === 'pending' ||
              myMembership?.status === 'declined' ||
              myMembership?.status === 'blocked'
            ? myMembership.status
            : 'accepted';

      const members = membersByRoomId.get(room.id) ?? [];
      const pendingApprovalCount = members.filter(
        (m) => m.status === 'pending',
      ).length;
      const otherAcceptedCount = members.filter(
        (m) => m.userId !== userId && m.status === 'accepted',
      ).length;
      const isBlocked =
        room.kind === 'dm'
          ? members.some((m) => m.status === 'blocked')
          : membershipStatus === 'blocked';

      const canSend =
        room.kind === 'global'
          ? true
          : !isBlocked &&
            membershipStatus === 'accepted' &&
            otherAcceptedCount > 0;

      const invitedByName = myMembership?.invitedByUserId
        ? (userDisplayById.get(myMembership.invitedByUserId) ?? null)
        : null;

      return {
        id: room.id,
        kind:
          room.kind === 'dm'
            ? 'dm'
            : room.kind === 'group'
              ? 'group'
              : 'global',
        slug: room.slug ?? null,
        name: room.kind === 'dm' && partner ? partner.displayName : room.name,
        membershipStatus,
        canSend,
        isBlocked,
        pendingApprovalCount,
        unreadCount: unreadCountByRoomId.get(room.id) ?? 0,
        invitedByName,
        partner,
        lastMessagePreview: latest?.preview ?? null,
        lastMessageAt: latest?.createdAt ?? null,
        updatedAt: room.updatedAt.toISOString(),
      };
    });
  }

  async getUnreadSummary(userId: string): Promise<ChatUnreadSummaryDto> {
    const rooms = await this.listRooms(userId);
    const unreadRoomsCount = rooms.filter((r) => r.unreadCount > 0).length;
    const pendingRequestCount = rooms.filter(
      (r) => r.membershipStatus === 'pending',
    ).length;
    return {
      unreadChatCount: unreadRoomsCount + pendingRequestCount,
      unreadRoomsCount,
      pendingRequestCount,
    };
  }

  async markRoomRead(roomId: string, userId: string): Promise<void> {
    const db = this.requireDb();
    await this.assertRoomAccess(roomId, userId);
    await db
      .update(chatRoomMembers)
      .set({ lastReadAt: new Date() })
      .where(
        and(
          eq(chatRoomMembers.roomId, roomId),
          eq(chatRoomMembers.userId, userId),
        ),
      );
  }

  async searchUsers(
    currentUserId: string,
    query?: string,
  ): Promise<ChatUserSummaryDto[]> {
    const db = this.requireDb();
    const q = query?.trim();
    const pattern = q ? `%${q}%` : null;

    const rows = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        nickname: users.nickname,
        role: users.role,
        avatarObjectKey: users.avatarObjectKey,
        presenceMode: users.presenceMode,
        lastActiveAt: users.lastActiveAt,
      })
      .from(users)
      .where(
        and(
          eq(users.isActive, true),
          ne(users.id, currentUserId),
          pattern
            ? or(
                ilike(users.fullName, pattern),
                ilike(users.nickname, pattern),
              )
            : undefined,
        ),
      )
      .limit(20);

    return Promise.all(
      rows.map(async (row) => ({
        id: row.id,
        displayName: toDisplayName(row),
        role: row.role,
        avatarUrl: await this.presignInlineOrNull(row.avatarObjectKey),
        presenceStatus: resolveEffectivePresenceStatus(
          row.presenceMode,
          row.lastActiveAt,
        ),
      })),
    );
  }

  async getOrCreateDmRoom(
    currentUserId: string,
    targetUserId: string,
  ): Promise<ChatRoomDto> {
    if (currentUserId === targetUserId) {
      throw new BadRequestException(
        'Cannot start a direct message with yourself',
      );
    }

    const db = this.requireDb();
    const [target] = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        nickname: users.nickname,
        role: users.role,
        avatarObjectKey: users.avatarObjectKey,
        presenceMode: users.presenceMode,
        lastActiveAt: users.lastActiveAt,
        isActive: users.isActive,
      })
      .from(users)
      .where(eq(users.id, targetUserId))
      .limit(1);

    if (!target || !target.isActive) {
      throw new NotFoundException('User not found');
    }

    const dmKey = [currentUserId, targetUserId].sort().join(':');
    const partnerName = toDisplayName(target);

    const { room, myStatus, otherStatus } = await db.transaction(async (tx) => {
      await tx
        .insert(chatRooms)
        .values({
          kind: 'dm',
          dmKey,
          name: partnerName,
          ownerUserId: currentUserId,
        })
        .onConflictDoNothing({ target: chatRooms.dmKey });

      const [resolved] = await tx
        .select()
        .from(chatRooms)
        .where(eq(chatRooms.dmKey, dmKey))
        .limit(1);
      if (!resolved) {
        throw new ServiceUnavailableException('Unable to open direct message');
      }

      await tx
        .insert(chatRoomMembers)
        .values([
          {
            roomId: resolved.id,
            userId: currentUserId,
            status: 'accepted',
          },
          {
            roomId: resolved.id,
            userId: targetUserId,
            status: 'pending',
            invitedByUserId: currentUserId,
          },
        ])
        .onConflictDoNothing();

      // Re-open declined/deleted request cleanly for caller unless blocked
      const existingMembers = await tx
        .select({
          userId: chatRoomMembers.userId,
          status: chatRoomMembers.status,
          deletedAt: chatRoomMembers.deletedAt,
        })
        .from(chatRoomMembers)
        .where(eq(chatRoomMembers.roomId, resolved.id));

      const callerRow = existingMembers.find((m) => m.userId === currentUserId);
      const targetRow = existingMembers.find((m) => m.userId === targetUserId);

      if (targetRow?.status === 'blocked') {
        throw new ForbiddenException('This user has blocked this chat');
      }

      if (callerRow?.status === 'declined' || callerRow?.deletedAt) {
        await tx
          .update(chatRoomMembers)
          .set({
            status:
              callerRow.status === 'blocked' ? 'blocked' : 'accepted',
            deletedAt: null,
          })
          .where(
            and(
              eq(chatRoomMembers.roomId, resolved.id),
              eq(chatRoomMembers.userId, currentUserId),
            ),
          );
      }

      return {
        room: resolved,
        myStatus:
          callerRow?.status === 'blocked'
            ? ('blocked' as const)
            : callerRow?.status === 'pending'
              ? ('pending' as const)
              : ('accepted' as const),
        otherStatus: targetRow?.status ?? 'pending',
      };
    });

    const isBlocked = myStatus === 'blocked' || otherStatus === 'blocked';
    return {
      id: room.id,
      kind: 'dm',
      slug: null,
      name: partnerName,
      membershipStatus: myStatus,
      canSend: !isBlocked && myStatus === 'accepted' && otherStatus === 'accepted',
      isBlocked,
      pendingApprovalCount: otherStatus === 'pending' ? 1 : 0,
      unreadCount: 0,
      invitedByName: null,
      partner: {
        id: target.id,
        displayName: partnerName,
        role: target.role,
        avatarUrl: await this.presignInlineOrNull(target.avatarObjectKey),
        presenceStatus: resolveEffectivePresenceStatus(
          target.presenceMode,
          target.lastActiveAt,
        ),
      },
      lastMessagePreview: null,
      lastMessageAt: null,
      updatedAt: room.updatedAt.toISOString(),
    };
  }

  async createGroupRoom(
    currentUserId: string,
    name: string,
    memberUserIds: string[],
  ): Promise<ChatRoomDto> {
    const cleanName = name.trim();
    if (cleanName.length < 2 || cleanName.length > 60) {
      throw new BadRequestException(
        'Group name must be between 2 and 60 characters',
      );
    }

    const invitedIds = Array.from(
      new Set(memberUserIds.filter((id) => id !== currentUserId)),
    );
    if (invitedIds.length === 0) {
      throw new BadRequestException('Select at least one other user to invite');
    }

    const db = this.requireDb();
    const activeInvited = await db
      .select({ id: users.id })
      .from(users)
      .where(and(inArray(users.id, invitedIds), eq(users.isActive, true)));

    if (activeInvited.length === 0) {
      throw new NotFoundException('No active users found to invite');
    }

    const room = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(chatRooms)
        .values({
          kind: 'group',
          name: cleanName,
          ownerUserId: currentUserId,
        })
        .returning();

      await tx.insert(chatRoomMembers).values([
        {
          roomId: created.id,
          userId: currentUserId,
          status: 'accepted',
        },
        ...activeInvited.map((u) => ({
          roomId: created.id,
          userId: u.id,
          status: 'pending' as const,
          invitedByUserId: currentUserId,
        })),
      ]);

      return created;
    });

    return {
      id: room.id,
      kind: 'group',
      slug: null,
      name: room.name,
      membershipStatus: 'accepted',
      canSend: false,
      isBlocked: false,
      pendingApprovalCount: activeInvited.length,
      unreadCount: 0,
      invitedByName: null,
      partner: null,
      lastMessagePreview: null,
      lastMessageAt: null,
      updatedAt: room.updatedAt.toISOString(),
    };
  }

  async respondToRequest(
    roomId: string,
    userId: string,
    decision: 'accept' | 'decline',
  ): Promise<void> {
    const db = this.requireDb();
    const { room, membership } = await this.assertRoomAccess(roomId, userId);
    if (room.kind === 'global' || !membership) {
      throw new BadRequestException('Global room does not use invitations');
    }
    if (membership.status !== 'pending') {
      return;
    }

    await db
      .update(chatRoomMembers)
      .set({
        status: decision === 'accept' ? 'accepted' : 'declined',
        lastReadAt: new Date(),
      })
      .where(
        and(
          eq(chatRoomMembers.roomId, roomId),
          eq(chatRoomMembers.userId, userId),
        ),
      );
  }

  async deleteRoom(roomId: string, userId: string): Promise<void> {
    const db = this.requireDb();
    const { room, membership } = await this.assertRoomAccess(roomId, userId);
    if (room.kind === 'global' || !membership) {
      throw new BadRequestException('Global channel cannot be deleted');
    }
    const now = new Date();
    await db
      .update(chatRoomMembers)
      .set({
        deletedAt: now,
        lastReadAt: now,
      })
      .where(
        and(
          eq(chatRoomMembers.roomId, roomId),
          eq(chatRoomMembers.userId, userId),
        ),
      );
  }

  async blockRoom(roomId: string, userId: string): Promise<void> {
    const db = this.requireDb();
    const { room, membership } = await this.assertRoomAccess(roomId, userId);
    if (room.kind === 'global' || !membership) {
      throw new BadRequestException('Global channel cannot be blocked');
    }
    await db
      .update(chatRoomMembers)
      .set({
        status: 'blocked',
        lastReadAt: new Date(),
      })
      .where(
        and(
          eq(chatRoomMembers.roomId, roomId),
          eq(chatRoomMembers.userId, userId),
        ),
      );
  }

  async unblockRoom(roomId: string, userId: string): Promise<void> {
    const db = this.requireDb();
    const { room, membership } = await this.assertRoomAccess(roomId, userId);
    if (room.kind === 'global' || !membership) {
      throw new BadRequestException('Global channel cannot be unblocked');
    }
    if (membership.status !== 'blocked') return;
    await db
      .update(chatRoomMembers)
      .set({
        status: 'accepted',
        deletedAt: null,
        lastReadAt: new Date(),
      })
      .where(
        and(
          eq(chatRoomMembers.roomId, roomId),
          eq(chatRoomMembers.userId, userId),
        ),
      );
  }

  async listMessages(
    roomId: string,
    userId: string,
    limit = 80,
  ): Promise<ChatMessageDto[]> {
    const db = this.requireDb();
    const { room, membership } = await this.assertRoomAccess(roomId, userId);

    if (room.kind === 'global') {
      await this.ensureGlobalRoom(userId);
    }

    if (room.kind === 'global' || membership?.status === 'accepted') {
      await db
        .update(chatRoomMembers)
        .set({ lastReadAt: new Date() })
        .where(
          and(
            eq(chatRoomMembers.roomId, roomId),
            eq(chatRoomMembers.userId, userId),
          ),
        );
    }

    const safeLimit = Math.min(200, Math.max(1, limit));
    const rows = await db
      .select({
        id: chatMessages.id,
        roomId: chatMessages.roomId,
        senderUserId: chatMessages.senderUserId,
        body: chatMessages.body,
        imageObjectKey: chatMessages.imageObjectKey,
        imageSizeBytes: chatMessages.imageSizeBytes,
        createdAt: chatMessages.createdAt,
        fullName: users.fullName,
        nickname: users.nickname,
        senderRole: users.role,
        avatarObjectKey: users.avatarObjectKey,
        presenceMode: users.presenceMode,
        lastActiveAt: users.lastActiveAt,
      })
      .from(chatMessages)
      .innerJoin(users, eq(chatMessages.senderUserId, users.id))
      .where(
        membership?.deletedAt
          ? and(
              eq(chatMessages.roomId, roomId),
              gt(chatMessages.createdAt, membership.deletedAt),
            )
          : eq(chatMessages.roomId, roomId),
      )
      .orderBy(desc(chatMessages.createdAt))
      .limit(safeLimit);

    const chronological = [...rows].reverse();
    return Promise.all(
      chronological.map(async (row) => ({
        id: row.id,
        roomId: row.roomId,
        senderUserId: row.senderUserId,
        senderName: toDisplayName(row),
        senderRole: row.senderRole,
        senderAvatarUrl: await this.presignInlineOrNull(row.avatarObjectKey),
        senderPresenceStatus: resolveEffectivePresenceStatus(
          row.presenceMode,
          row.lastActiveAt,
        ),
        body: row.body,
        imageUrl: await this.presignInlineOrNull(row.imageObjectKey),
        imageSizeBytes: row.imageSizeBytes ?? null,
        createdAt: row.createdAt.toISOString(),
      })),
    );
  }

  async createImageUploadUrl(
    roomId: string,
    userId: string,
    contentType: string,
    contentLength: number,
  ): Promise<ChatImageUploadUrlDto> {
    await this.assertCanSend(roomId, userId);

    const ext = ALLOWED_IMAGE_EXT[contentType];
    if (!ext) {
      throw new BadRequestException('Only PNG, JPEG, or WebP images are allowed');
    }
    if (
      !Number.isSafeInteger(contentLength) ||
      contentLength < 1 ||
      contentLength > MAX_IMAGE_UPLOAD_BYTES
    ) {
      throw new BadRequestException('Chat images must be 5 MB or smaller');
    }

    const objectKey = `chat-images/${roomId}/${userId}/${randomUUID()}.${ext}`;
    const uploadUrl = await this.storage.createPresignedUploadUrl(
      objectKey,
      contentType,
      300,
      contentLength,
    );
    return {
      uploadUrl,
      objectKey,
      maxSizeBytes: MAX_IMAGE_UPLOAD_BYTES,
    };
  }

  async sendMessage(
    roomId: string,
    userId: string,
    body?: string,
    imageObjectKey?: string,
  ): Promise<ChatMessageDto> {
    const db = this.requireDb();
    await this.assertCanSend(roomId, userId);

    const cleanBody = (body ?? '').trim();
    const cleanKey = imageObjectKey?.trim() || null;

    if (!cleanBody && !cleanKey) {
      throw new BadRequestException('Message text or image is required');
    }

    let imageSizeBytes: number | null = null;
    if (cleanKey) {
      const expectedPrefix = `chat-images/${roomId}/${userId}/`;
      const objectName = cleanKey.startsWith(expectedPrefix)
        ? cleanKey.slice(expectedPrefix.length)
        : '';
      const objectMatch =
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$/i.exec(
          objectName,
        );
      if (!objectMatch) {
        throw new BadRequestException('Invalid chat image object key');
      }

      const metadata = await this.storage.getObjectMetadata(cleanKey);
      if (
        !metadata.contentLength ||
        metadata.contentLength < 1 ||
        metadata.contentLength > MAX_IMAGE_UPLOAD_BYTES ||
        !metadata.contentType ||
        ALLOWED_IMAGE_EXT[metadata.contentType] !== objectMatch[1].toLowerCase()
      ) {
        throw new BadRequestException(
          'Chat image is missing, oversized (> 5 MB), or has an invalid type',
        );
      }

      const prefixBytes = await this.storage.getObjectPrefix(cleanKey);
      if (!matchesImageSignature(metadata.contentType, prefixBytes)) {
        throw new BadRequestException('Uploaded file is not a valid image');
      }
      imageSizeBytes = metadata.contentLength;
    }

    const inserted = await db.transaction(async (tx) => {
      const [msg] = await tx
        .insert(chatMessages)
        .values({
          roomId,
          senderUserId: userId,
          body: cleanBody,
          imageObjectKey: cleanKey,
          imageSizeBytes,
        })
        .returning();

      await tx
        .update(chatRooms)
        .set({ updatedAt: new Date() })
        .where(eq(chatRooms.id, roomId));

      await tx
        .update(chatRoomMembers)
        .set({ lastReadAt: new Date() })
        .where(
          and(
            eq(chatRoomMembers.roomId, roomId),
            eq(chatRoomMembers.userId, userId),
          ),
        );

      return msg;
    });

    const [sender] = await db
      .select({
        fullName: users.fullName,
        nickname: users.nickname,
        role: users.role,
        avatarObjectKey: users.avatarObjectKey,
        presenceMode: users.presenceMode,
        lastActiveAt: users.lastActiveAt,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    return {
      id: inserted.id,
      roomId: inserted.roomId,
      senderUserId: inserted.senderUserId,
      senderName: sender ? toDisplayName(sender) : 'Reviewee',
      senderRole: sender?.role ?? 'reviewee',
      senderAvatarUrl: await this.presignInlineOrNull(sender?.avatarObjectKey),
      senderPresenceStatus: resolveEffectivePresenceStatus(
        sender?.presenceMode,
        sender?.lastActiveAt,
      ),
      body: inserted.body,
      imageUrl: await this.presignInlineOrNull(inserted.imageObjectKey),
      imageSizeBytes: inserted.imageSizeBytes ?? null,
      createdAt: inserted.createdAt.toISOString(),
    };
  }
}
