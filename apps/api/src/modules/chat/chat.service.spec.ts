import {
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_IMAGE_UPLOAD_BYTES } from '../../common/image-upload.js';
import type { StorageService } from '../../common/storage.service.js';
import { ChatService } from './chat.service.js';

function createMockDb() {
  const selectQueue: unknown[] = [];

  const makeSelectChain = () => {
    const chain: Record<string, unknown> = {};
    const resolveNext = () => Promise.resolve(selectQueue.shift() ?? []);
    chain.from = vi.fn(() => chain);
    chain.innerJoin = vi.fn(() => chain);
    chain.where = vi.fn(() => chain);
    chain.orderBy = vi.fn(() => chain);
    chain.limit = vi.fn(() => resolveNext());
    chain.then = (
      onFulfilled?: (value: unknown) => unknown,
      onRejected?: (reason: unknown) => unknown,
    ) => resolveNext().then(onFulfilled, onRejected);
    return chain;
  };

  const db = {
    selectQueue,
    select: vi.fn(() => makeSelectChain()),
    insert: vi.fn(() => ({
      values: vi.fn((vals: Record<string, unknown>) => ({
        onConflictDoNothing: vi.fn(() => Promise.resolve()),
        returning: vi.fn(() =>
          Promise.resolve([
            {
              id: 'msg-1',
              roomId: vals.roomId ?? 'room-1',
              senderUserId: vals.senderUserId ?? 'user-1',
              body: vals.body ?? '',
              imageObjectKey: vals.imageObjectKey ?? null,
              imageSizeBytes: vals.imageSizeBytes ?? null,
              createdAt: new Date('2026-12-23T02:00:00.000Z'),
            },
          ]),
        ),
      })),
    })),
    update: vi.fn(() => ({
      set: vi.fn(() => ({
        where: vi.fn(() => Promise.resolve()),
      })),
    })),
    transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(db)),
  };

  return db;
}

describe('ChatService', () => {
  let db: ReturnType<typeof createMockDb>;
  let storage: {
    createPresignedUploadUrl: ReturnType<typeof vi.fn>;
    createPresignedDownloadUrl: ReturnType<typeof vi.fn>;
    getObjectMetadata: ReturnType<typeof vi.fn>;
    getObjectPrefix: ReturnType<typeof vi.fn>;
  };
  let service: ChatService;

  beforeEach(() => {
    db = createMockDb();
    storage = {
      createPresignedUploadUrl: vi.fn(() =>
        Promise.resolve('https://r2.example.com/upload'),
      ),
      createPresignedDownloadUrl: vi.fn(() =>
        Promise.resolve('https://r2.example.com/download'),
      ),
      getObjectMetadata: vi.fn(),
      getObjectPrefix: vi.fn(),
    };
    service = new ChatService(
      db as never,
      storage as unknown as StorageService,
    );
  });

  it('rejects oversized or unsupported image uploads before presigning', async () => {
    db.selectQueue.push([{ id: 'room-1', kind: 'global', slug: 'global', name: 'global' }]);
    db.selectQueue.push([{ roomId: 'room-1', userId: 'user-1', status: 'accepted' }]);

    await expect(
      service.createImageUploadUrl(
        'room-1',
        'user-1',
        'image/gif',
        1024,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    db.selectQueue.push([{ id: 'room-1', kind: 'global', slug: 'global', name: 'global' }]);
    db.selectQueue.push([{ roomId: 'room-1', userId: 'user-1', status: 'accepted' }]);

    await expect(
      service.createImageUploadUrl(
        'room-1',
        'user-1',
        'image/png',
        MAX_IMAGE_UPLOAD_BYTES + 1,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('creates presigned upload url within size limit', async () => {
    db.selectQueue.push([{ id: 'room-1', kind: 'global', slug: 'global', name: 'global' }]);
    db.selectQueue.push([{ roomId: 'room-1', userId: 'user-1', status: 'accepted' }]);

    const res = await service.createImageUploadUrl(
      'room-1',
      'user-1',
      'image/png',
      102_400,
    );

    expect(res.uploadUrl).toBe('https://r2.example.com/upload');
    expect(res.objectKey).toMatch(/^chat-images\/room-1\/user-1\/.*\.png$/);
    expect(res.maxSizeBytes).toBe(MAX_IMAGE_UPLOAD_BYTES);
  });

  it('blocks non-members from accessing a DM room', async () => {
    db.selectQueue.push([{ id: 'dm-1', kind: 'dm', slug: null, name: 'DM' }]);
    db.selectQueue.push([]);

    await expect(service.listMessages('dm-1', 'intruder')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('blocks sending messages in a DM or group until message request is approved', async () => {
    // DM where other user is still pending
    db.selectQueue.push([{ id: 'dm-1', kind: 'dm', slug: null, name: 'DM' }]);
    db.selectQueue.push([{ roomId: 'dm-1', userId: 'user-1', status: 'accepted' }]);
    db.selectQueue.push([
      { userId: 'user-1', status: 'accepted' },
      { userId: 'user-2', status: 'pending' },
    ]);

    await expect(
      service.sendMessage('dm-1', 'user-1', 'hi there'),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // Group where caller is pending approval
    db.selectQueue.push([{ id: 'grp-1', kind: 'group', slug: null, name: 'Study' }]);
    db.selectQueue.push([{ roomId: 'grp-1', userId: 'user-2', status: 'pending' }]);

    await expect(
      service.sendMessage('grp-1', 'user-2', 'hi group'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('prevents starting a DM with yourself', async () => {
    await expect(
      service.getOrCreateDmRoom('user-1', 'user-1'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('requires either text body or imageObjectKey when sending a message', async () => {
    db.selectQueue.push([{ id: 'room-1', kind: 'global', slug: 'global', name: 'global' }]);
    db.selectQueue.push([{ roomId: 'room-1', userId: 'user-1', status: 'accepted' }]);

    await expect(
      service.sendMessage('room-1', 'user-1', '   ', undefined),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('validates image signature and size when sending an image message', async () => {
    db.selectQueue.push([{ id: 'room-1', kind: 'global', slug: 'global', name: 'global' }]);
    db.selectQueue.push([{ roomId: 'room-1', userId: 'user-1', status: 'accepted' }]);
    storage.getObjectMetadata.mockResolvedValue({
      contentType: 'image/png',
      contentLength: 512,
    });
    // Invalid PNG magic bytes
    storage.getObjectPrefix.mockResolvedValue(new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7]));

    await expect(
      service.sendMessage(
        'room-1',
        'user-1',
        '',
        'chat-images/room-1/user-1/11111111-1111-4111-8111-111111111111.png',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    db.selectQueue.push([{ id: 'room-1', kind: 'global', slug: 'global', name: 'global' }]);
    db.selectQueue.push([{ roomId: 'room-1', userId: 'user-1', status: 'accepted' }]);
    db.selectQueue.push([
      {
        fullName: 'Juan Dela Cruz',
        nickname: 'Juan',
        role: 'reviewee',
        avatarObjectKey: null,
      },
    ]);
    storage.getObjectPrefix.mockResolvedValue(
      new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );

    const msg = await service.sendMessage(
      'room-1',
      'user-1',
      'hello',
      'chat-images/room-1/user-1/11111111-1111-4111-8111-111111111111.png',
    );
    expect(msg.senderName).toBe('Juan');
    expect(msg.imageUrl).toBe('https://r2.example.com/download');
  });

  it('prevents deleting or blocking the global channel and blocks sending when a DM is blocked', async () => {
    db.selectQueue.push([{ id: 'global-1', kind: 'global', slug: 'global', name: 'global' }]);
    db.selectQueue.push([{ roomId: 'global-1', userId: 'user-1', status: 'accepted' }]);
    await expect(service.deleteRoom('global-1', 'user-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );

    db.selectQueue.push([{ id: 'global-1', kind: 'global', slug: 'global', name: 'global' }]);
    db.selectQueue.push([{ roomId: 'global-1', userId: 'user-1', status: 'accepted' }]);
    await expect(service.blockRoom('global-1', 'user-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );

    // Blocked DM cannot send messages
    db.selectQueue.push([{ id: 'dm-1', kind: 'dm', slug: null, name: 'DM' }]);
    db.selectQueue.push([{ roomId: 'dm-1', userId: 'user-1', status: 'accepted' }]);
    db.selectQueue.push([
      { userId: 'user-1', status: 'accepted' },
      { userId: 'user-2', status: 'blocked' },
    ]);
    await expect(
      service.sendMessage('dm-1', 'user-1', 'hello?'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
