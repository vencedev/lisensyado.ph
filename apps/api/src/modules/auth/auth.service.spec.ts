import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { hashPassword } from './auth.crypto.js';
import { AuthService } from './auth.service.js';

function createFakeDb() {
  const insertedSessions: unknown[] = [];
  const db = {
    insert: () => ({
      values: (row: unknown) => {
        insertedSessions.push(row);
        return Promise.resolve([row]);
      },
    }),
  };
  return { db: db as never, insertedSessions };
}

describe('AuthService', () => {
  it('rejects duplicate email registration', async () => {
    const { db } = createFakeDb();
    const usersService = {
      findByEmail: vi.fn().mockResolvedValue({
        id: 'u1',
        email: 'a@b.com',
        fullName: 'A',
        role: 'reviewee',
        passwordHash: 'x:y',
      }),
    };
    const service = new AuthService(db, usersService as never);

    await expect(
      service.register({
        email: 'a@b.com',
        fullName: 'A',
        password: 'password123',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('registers a new reviewee and creates a session', async () => {
    const { db, insertedSessions } = createFakeDb();
    const usersService = {
      findByEmail: vi.fn().mockResolvedValue(null),
      createUser: vi.fn().mockResolvedValue({
        id: 'u1',
        email: 'new@lisensyado.ph',
        fullName: 'New User',
        role: 'reviewee',
      }),
      getProfileById: vi.fn().mockResolvedValue({
        id: 'u1',
        email: 'new@lisensyado.ph',
        fullName: 'New User',
        nickname: null,
        role: 'reviewee',
        targetExamDate: null,
        avatarUrl: null,
      }),
    };
    const service = new AuthService(db, usersService as never);

    const result = await service.register({
      email: 'new@lisensyado.ph',
      fullName: 'New User',
      password: 'password123',
    });

    expect(result.user.email).toBe('new@lisensyado.ph');
    expect(result.sessionToken.length).toBeGreaterThan(20);
    expect(insertedSessions).toHaveLength(1);
  });

  it('rejects invalid password on login and succeeds with valid password', async () => {
    const { db } = createFakeDb();
    const usersService = {
      findByEmail: vi.fn().mockResolvedValue({
        id: 'u1',
        email: 'a@b.com',
        fullName: 'A',
        nickname: null,
        role: 'reviewee',
        passwordHash: hashPassword('correct-pass'),
      }),
      getProfileById: vi.fn().mockResolvedValue({
        id: 'u1',
        email: 'a@b.com',
        fullName: 'A',
        nickname: null,
        role: 'reviewee',
        targetExamDate: null,
        avatarUrl: null,
      }),
    };
    const service = new AuthService(db, usersService as never);

    await expect(
      service.login({ email: 'a@b.com', password: 'wrong' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    const res = await service.login({
      email: 'a@b.com',
      password: 'correct-pass',
    });
    expect(res.user.id).toBe('u1');
    expect(res.sessionToken.length).toBeGreaterThan(20);
  });
});
