import {
  ConflictException,
  HttpException,
  HttpStatus,
  UnauthorizedException,
} from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { authLoginChallenges, sessions, users } from '../../db/schema.js';
import { hashPassword, hashSessionToken } from './auth.crypto.js';
import { AuthService } from './auth.service.js';

type SessionRow = {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
};

type ChallengeRow = {
  id: string;
  userId: string;
  pendingTokenHash: string;
  status: string;
  expiresAt: Date;
  createdAt: Date;
  emailCodeHash: string | null;
  emailCodeAttempts: number;
  emailCodeSends: number;
  emailCodeExpiresAt: Date | null;
  emailCodeSentAt: Date | null;
};

function createFakeDb(
  initialSessions: SessionRow[] = [],
  allowMultipleSessions = false,
  isActive = true,
) {
  const state = {
    sessions: [...initialSessions],
    challenges: [] as ChallengeRow[],
    allowMultipleSessions,
    isActive,
  };

  function selectedRows(table: unknown) {
    if (table === users) {
      return [
        {
          id: 'u1',
          allowMultipleSessions: state.allowMultipleSessions,
          isActive: state.isActive,
        },
      ];
    }
    if (table === sessions) {
      return state.sessions.filter((session) => session.expiresAt > new Date());
    }
    if (table === authLoginChallenges) return state.challenges;
    return [];
  }

  function selectBuilder() {
    let table: unknown;
    const builder = {
      from(value: unknown) {
        table = value;
        return builder;
      },
      where() {
        return builder;
      },
      for() {
        return builder;
      },
      limit() {
        return Promise.resolve(selectedRows(table).slice(0, 1));
      },
    };
    return builder;
  }

  const db = {
    select: selectBuilder,
    insert: (table: unknown) => ({
      values: async (row: SessionRow | ChallengeRow) => {
        if (table === sessions) state.sessions.push(row as SessionRow);
        if (table === authLoginChallenges) {
          const challenge = row as ChallengeRow;
          state.challenges.push({
            ...challenge,
            emailCodeAttempts: challenge.emailCodeAttempts ?? 0,
            emailCodeSends: challenge.emailCodeSends ?? 0,
            emailCodeHash: challenge.emailCodeHash ?? null,
            emailCodeExpiresAt: challenge.emailCodeExpiresAt ?? null,
            emailCodeSentAt: challenge.emailCodeSentAt ?? null,
          });
        }
        return [row];
      },
    }),
    delete: (table: unknown) => ({
      where: async () => {
        if (table === sessions) state.sessions = [];
        if (table === authLoginChallenges) state.challenges = [];
        return [];
      },
    }),
    update: (table: unknown) => ({
      set: (values: Partial<ChallengeRow>) => ({
        where: async () => {
          if (table === authLoginChallenges && state.challenges.length > 0) {
            Object.assign(state.challenges[0], values);
          }
          return [];
        },
      }),
    }),
    transaction: async <T>(callback: (tx: typeof db) => Promise<T>) =>
      callback(db),
  };

  return { db: db as never, state };
}

function createUsersService() {
  return {
    findByEmail: vi.fn().mockResolvedValue({
      id: 'u1',
      email: 'a@gmail.com',
      fullName: 'A',
      role: 'reviewee',
      passwordHash: hashPassword('correct-pass'),
      isActive: true,
    }),
    getProfileById: vi.fn().mockResolvedValue({
      id: 'u1',
      email: 'a@gmail.com',
      fullName: 'A',
      nickname: null,
      schoolName: null,
      role: 'reviewee',
      targetExamDate: null,
      avatarUrl: null,
    }),
    findById: vi.fn(),
    findActiveById: vi.fn(),
    createUser: vi.fn(),
  };
}

describe('AuthService', () => {
  const originalOtpSecret = process.env.AUTH_OTP_SECRET;

  afterEach(() => {
    if (originalOtpSecret === undefined) {
      delete process.env.AUTH_OTP_SECRET;
    } else {
      process.env.AUTH_OTP_SECRET = originalOtpSecret;
    }
  });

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
    const { db, state } = createFakeDb();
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
        nickname: 'New',
        schoolName: 'University of the Philippines - Diliman',
        role: 'reviewee',
        targetExamDate: null,
        avatarUrl: null,
      }),
    };
    const service = new AuthService(db, usersService as never);

    const result = await service.register({
      email: 'new@lisensyado.ph',
      fullName: 'New User',
      nickname: 'New',
      schoolName: 'University of the Philippines - Diliman',
      password: 'password123',
    });

    expect(result.user.email).toBe('new@lisensyado.ph');
    expect(result.user.schoolName).toBe(
      'University of the Philippines - Diliman',
    );
    expect(usersService.createUser).toHaveBeenCalledWith(
      expect.objectContaining({
        nickname: 'New',
        schoolName: 'University of the Philippines - Diliman',
      }),
    );
    expect(result.sessionToken.length).toBeGreaterThan(20);
    expect(state.sessions).toHaveLength(1);
  });

  it('waits for approval before replacing the active session', async () => {
    const { db, state } = createFakeDb([
      {
        userId: 'u1',
        tokenHash: hashSessionToken('existing-session'),
        expiresAt: new Date(Date.now() + 60_000),
      },
    ]);
    const service = new AuthService(db, createUsersService() as never);

    const outcome = await service.login({
      email: 'a@gmail.com',
      password: 'correct-pass',
    });

    expect(outcome).toMatchObject({
      requiresApproval: true,
    });
    expect(state.sessions).toHaveLength(1);
    expect(state.challenges).toHaveLength(1);
    if (!('requiresApproval' in outcome)) {
      throw new Error('Expected an approval request');
    }
    expect(
      state.challenges[0].pendingTokenHash,
    ).toBe(hashSessionToken(outcome.pendingSessionToken));
    await expect(
      service.getLoginApprovalStatus(
        outcome.challengeId,
        outcome.pendingSessionToken,
      ),
    ).resolves.toMatchObject({ status: 'pending' });

    await service.approveLoginRequest(
      'u1',
      'existing-session',
      outcome.challengeId,
    );
    expect(state.sessions).toHaveLength(0);

    await expect(
      service.getLoginApprovalStatus(
        outcome.challengeId,
        outcome.pendingSessionToken,
      ),
    ).resolves.toMatchObject({
      status: 'approved',
      user: { id: 'u1' },
    });
    expect(state.sessions).toHaveLength(1);
    expect(state.sessions[0].tokenHash).toBe(
      hashSessionToken(outcome.pendingSessionToken),
    );
    await expect(
      service.getLoginApprovalStatus(
        outcome.challengeId,
        outcome.pendingSessionToken,
      ),
    ).resolves.toMatchObject({ status: 'approved' });
    expect(state.sessions).toHaveLength(1);
  });

  it('creates an additional session when multi-device login is enabled', async () => {
    const { db, state } = createFakeDb(
      [
        {
          userId: 'u1',
          tokenHash: hashSessionToken('existing-session'),
          expiresAt: new Date(Date.now() + 60_000),
        },
      ],
      true,
    );
    const service = new AuthService(db, createUsersService() as never);

    const outcome = await service.login({
      email: 'a@gmail.com',
      password: 'correct-pass',
    });

    expect(outcome).toHaveProperty('sessionToken');
    expect(state.sessions).toHaveLength(2);
    expect(state.sessions[0].tokenHash).toBe(
      hashSessionToken('existing-session'),
    );
    expect(state.challenges).toHaveLength(0);
  });

  it('keeps existing sessions when multi-device login is disabled', async () => {
    const { db, state } = createFakeDb([
      {
        userId: 'u1',
        tokenHash: hashSessionToken('first-session'),
        expiresAt: new Date(Date.now() + 60_000),
      },
      {
        userId: 'u1',
        tokenHash: hashSessionToken('second-session'),
        expiresAt: new Date(Date.now() + 60_000),
      },
    ]);
    const service = new AuthService(db, createUsersService() as never);

    const outcome = await service.login({
      email: 'a@gmail.com',
      password: 'correct-pass',
    });

    expect(outcome).toHaveProperty('requiresApproval', true);
    expect(state.sessions.map((session) => session.tokenHash)).toEqual([
      hashSessionToken('first-session'),
      hashSessionToken('second-session'),
    ]);
  });

  it('denies a request without replacing the existing session', async () => {
    const { db, state } = createFakeDb([
      {
        userId: 'u1',
        tokenHash: hashSessionToken('existing-session'),
        expiresAt: new Date(Date.now() + 60_000),
      },
    ]);
    const service = new AuthService(db, createUsersService() as never);

    const outcome = await service.login({
      email: 'a@gmail.com',
      password: 'correct-pass',
    });
    if (!('requiresApproval' in outcome)) {
      throw new Error('Expected an approval request');
    }
    await service.denyLoginRequest('u1', 'existing-session', outcome.challengeId);

    expect(state.sessions).toHaveLength(1);
    expect(state.sessions[0].tokenHash).toBe(hashSessionToken('existing-session'));
    await expect(
      service.getLoginApprovalStatus(
        outcome.challengeId,
        outcome.pendingSessionToken,
      ),
    ).resolves.toMatchObject({ status: 'denied' });
  });

  it('does not approve an expired request', async () => {
    const { db, state } = createFakeDb([
      {
        userId: 'u1',
        tokenHash: hashSessionToken('existing-session'),
        expiresAt: new Date(Date.now() + 60_000),
      },
    ]);
    const service = new AuthService(db, createUsersService() as never);
    const outcome = await service.login({
      email: 'a@gmail.com',
      password: 'correct-pass',
    });
    if (!('requiresApproval' in outcome)) {
      throw new Error('Expected an approval request');
    }
    state.challenges[0].expiresAt = new Date(Date.now() - 1);

    await expect(
      service.approveLoginRequest('u1', 'existing-session', outcome.challengeId),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(state.sessions).toHaveLength(1);
  });

  it('does not let another user resolve an approval request', async () => {
    const { db } = createFakeDb([
      {
        userId: 'u1',
        tokenHash: hashSessionToken('existing-session'),
        expiresAt: new Date(Date.now() + 60_000),
      },
    ]);
    const service = new AuthService(db, createUsersService() as never);
    const outcome = await service.login({
      email: 'a@gmail.com',
      password: 'correct-pass',
    });
    if (!('requiresApproval' in outcome)) {
      throw new Error('Expected an approval request');
    }

    await expect(
      service.denyLoginRequest('other-user', 'existing-session', outcome.challengeId),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('lets a pending login recover by email code and replaces the old session', async () => {
    process.env.AUTH_OTP_SECRET = 'test-secret-with-adequate-entropy';
    const { db, state } = createFakeDb([
      {
        userId: 'u1',
        tokenHash: hashSessionToken('existing-session'),
        expiresAt: new Date(Date.now() + 60_000),
      },
    ]);
    let sentCode = '';
    const notifications = {
      sendLoginCode: vi.fn(async (_email: string, _challengeId: string, code: string) => {
        sentCode = code;
      }),
    };
    const service = new AuthService(
      db,
      createUsersService() as never,
      undefined,
      notifications as never,
    );
    const outcome = await service.login({
      email: 'a@gmail.com',
      password: 'correct-pass',
    });
    if (!('requiresApproval' in outcome)) {
      throw new Error('Expected an approval request');
    }

    await service.sendLoginEmailCode(
      outcome.challengeId,
      outcome.pendingSessionToken,
    );
    await expect(
      service.sendLoginEmailCode(
        outcome.challengeId,
        outcome.pendingSessionToken,
      ),
    ).rejects.toMatchObject({ status: HttpStatus.TOO_MANY_REQUESTS });
    expect(notifications.sendLoginCode).toHaveBeenCalledWith(
      'a@gmail.com',
      outcome.challengeId,
      expect.stringMatching(/^\d{6}$/),
    );
    expect(state.sessions).toHaveLength(1);

    const result = await service.verifyLoginEmailCode(
      outcome.challengeId,
      outcome.pendingSessionToken,
      sentCode,
    );
    expect(result.user.id).toBe('u1');
    expect(state.sessions).toHaveLength(1);
    expect(state.sessions[0].tokenHash).toBe(
      hashSessionToken(outcome.pendingSessionToken),
    );
    expect(state.challenges[0].status).toBe('claimed');
  });

  it('limits incorrect email-code attempts without granting a session', async () => {
    process.env.AUTH_OTP_SECRET = 'test-secret-with-adequate-entropy';
    const { db, state } = createFakeDb([
      {
        userId: 'u1',
        tokenHash: hashSessionToken('existing-session'),
        expiresAt: new Date(Date.now() + 60_000),
      },
    ]);
    const service = new AuthService(
      db,
      createUsersService() as never,
      undefined,
      { sendLoginCode: vi.fn() } as never,
    );
    const outcome = await service.login({
      email: 'a@gmail.com',
      password: 'correct-pass',
    });
    if (!('requiresApproval' in outcome)) {
      throw new Error('Expected an approval request');
    }
    await service.sendLoginEmailCode(
      outcome.challengeId,
      outcome.pendingSessionToken,
    );

    for (let attempt = 0; attempt < 5; attempt++) {
      await expect(
        service.verifyLoginEmailCode(
          outcome.challengeId,
          outcome.pendingSessionToken,
          '000000',
        ),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    }
    await expect(
      service.verifyLoginEmailCode(
        outcome.challengeId,
        outcome.pendingSessionToken,
        '000000',
      ),
    ).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
    } satisfies Partial<HttpException>);
    await expect(
      service.sendLoginEmailCode(
        outcome.challengeId,
        outcome.pendingSessionToken,
      ),
    ).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
    } satisfies Partial<HttpException>);
    expect(state.sessions).toHaveLength(1);
  });

  it('checks PostgreSQL before trusting a cached session user', async () => {
    const { db } = createFakeDb();
    const redis = {
      getSession: vi.fn().mockResolvedValue({
        id: 'u1',
        email: 'a@gmail.com',
        fullName: 'A',
        role: 'reviewee',
      }),
      deleteSession: vi.fn(),
    };
    const usersService = createUsersService();
    const service = new AuthService(db, usersService as never, redis as never);

    await expect(service.getSessionUser('revoked-token')).resolves.toBeNull();
    expect(redis.getSession).not.toHaveBeenCalled();
    expect(redis.deleteSession).toHaveBeenCalledOnce();
  });

  it('rejects login for deactivated accounts', async () => {
    const { db } = createFakeDb();
    const usersService = createUsersService();
    usersService.findByEmail.mockResolvedValue({
      id: 'u1',
      email: 'a@gmail.com',
      fullName: 'A',
      role: 'reviewee',
      passwordHash: hashPassword('correct-pass'),
      isActive: false,
    });
    const service = new AuthService(db, usersService as never);

    await expect(
      service.login({ email: 'a@gmail.com', password: 'correct-pass' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('does not create a session if the account is deactivated during login', async () => {
    const { db, state } = createFakeDb([], false, false);
    const service = new AuthService(db, createUsersService() as never);

    await expect(
      service.login({ email: 'a@gmail.com', password: 'correct-pass' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(state.sessions).toHaveLength(0);
  });

  it('rejects existing sessions for deactivated accounts', async () => {
    const token = 'existing-session';
    const { db } = createFakeDb([
      {
        userId: 'u1',
        tokenHash: hashSessionToken(token),
        expiresAt: new Date(Date.now() + 60_000),
      },
    ]);
    const usersService = createUsersService();
    usersService.findActiveById.mockResolvedValue(null);
    const service = new AuthService(db, usersService as never);

    await expect(service.getSessionUser(token)).resolves.toBeNull();
    expect(usersService.findActiveById).toHaveBeenCalledWith('u1');
  });

  it('revokes stored sessions and their Redis cache entries for a user', async () => {
    const returning = vi.fn().mockResolvedValue([
      { tokenHash: 'session-hash-1' },
      { tokenHash: 'session-hash-2' },
    ]);
    const where = vi.fn().mockReturnValue({ returning });
    const db = {
      delete: vi.fn().mockReturnValue({ where }),
    };
    const redis = { deleteSession: vi.fn().mockResolvedValue(undefined) };
    const service = new AuthService(
      db as never,
      createUsersService() as never,
      redis as never,
    );

    await service.revokeUserSessions('u1');

    expect(db.delete).toHaveBeenCalledWith(sessions);
    expect(where).toHaveBeenCalledOnce();
    expect(redis.deleteSession).toHaveBeenCalledWith('session-hash-1');
    expect(redis.deleteSession).toHaveBeenCalledWith('session-hash-2');
  });

  it('rejects invalid passwords and creates a first session for valid credentials', async () => {
    const { db, state } = createFakeDb();
    const service = new AuthService(db, createUsersService() as never);

    await expect(
      service.login({ email: 'a@gmail.com', password: 'wrong' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    const result = await service.login({
      email: 'a@gmail.com',
      password: 'correct-pass',
    });
    expect('sessionToken' in result).toBe(true);
    expect(state.sessions).toHaveLength(1);
  });
});
