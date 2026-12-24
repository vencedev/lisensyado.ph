import {
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Optional,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { and, eq, gt, inArray } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { DRIZZLE_DB } from '../../db/db.module.js';
import type { Database } from '../../db/index.js';
import {
  authLoginChallenges,
  oauthAccounts,
  sessions,
  users,
} from '../../db/schema.js';
import { RedisService } from '../../infra/redis/redis.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import {
  UsersService,
  type PublicUser,
  type UserSummary,
} from '../users/users.service.js';
import {
  generateSessionToken,
  generateLoginCode,
  hashLoginCode,
  hashPassword,
  hashSessionToken,
  maskEmail,
  verifyLoginCode,
  verifyPassword,
} from './auth.crypto.js';
import type { LoginDto, RegisterDto } from './auth.dto.js';

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SESSION_CACHE_TTL_SECONDS = 300;
const LOGIN_APPROVAL_TTL_MS = 24 * 60 * 60 * 1000;
const LOGIN_CODE_TTL_MS = 10 * 60 * 1000;
const LOGIN_CODE_RESEND_DELAY_MS = 60 * 1000;
const LOGIN_CODE_MAX_ATTEMPTS = 5;
const LOGIN_CODE_MAX_SENDS = 3;

export type AuthLoginOutcome =
  | { user: PublicUser; sessionToken: string }
  | {
      requiresApproval: true;
      challengeId: string;
      pendingSessionToken: string;
      expiresAt: Date;
    };

@Injectable()
export class AuthService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database | null,
    private readonly usersService: UsersService,
    @Optional() private readonly redisService?: RedisService,
    @Optional() private readonly notificationsService?: NotificationsService,
  ) {}

  private requireDb(): Database {
    if (!this.db) {
      throw new ServiceUnavailableException('Database is not configured');
    }
    return this.db;
  }

  private requireLoginCodeSecret(): string {
    const secret = process.env.AUTH_OTP_SECRET?.trim();
    if (!secret || secret.length < 32) {
      throw new ServiceUnavailableException(
        'Email sign-in verification is not configured',
      );
    }
    return secret;
  }

  private async createSession(userId: string): Promise<string> {
    const token = generateSessionToken();
    const tokenHash = hashSessionToken(token);
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    await this.requireDb().insert(sessions).values({
      userId,
      tokenHash,
      expiresAt,
    });
    return token;
  }

  async register(
    dto: RegisterDto,
  ): Promise<{ user: PublicUser; sessionToken: string }> {
    const existing = await this.usersService.findByEmail(dto.email);
    if (existing) {
      throw new ConflictException('Email is already registered');
    }
    const created = await this.usersService.createUser({
      email: dto.email,
      fullName: dto.fullName,
      nickname: dto.nickname.trim(),
      schoolName: dto.schoolName.trim(),
      passwordHash: hashPassword(dto.password),
    });
    const user = await this.usersService.getProfileById(created.id);
    if (!user) throw new ServiceUnavailableException('Created user was not found');
    const sessionToken = await this.createSession(user.id);
    void this.notificationsService
      ?.sendWelcomeEmail(user.id)
      .catch(() => undefined);
    return { user, sessionToken };
  }

  async login(dto: LoginDto): Promise<AuthLoginOutcome> {
    const existing = await this.usersService.findByEmail(dto.email);
    if (
      !existing?.passwordHash ||
      !existing.isActive ||
      !verifyPassword(dto.password, existing.passwordHash)
    ) {
      throw new UnauthorizedException('Invalid email or password');
    }
    const user = await this.usersService.getProfileById(existing.id);
    if (!user) throw new UnauthorizedException('Invalid email or password');
    return this.beginLogin(existing.id, user);
  }

  private async beginLogin(
    userId: string,
    user: PublicUser,
  ): Promise<AuthLoginOutcome> {
    const challengeId = randomUUID();
    const pendingSessionToken = generateSessionToken();
    const expiresAt = new Date(Date.now() + LOGIN_APPROVAL_TTL_MS);
    const result = await this.requireDb().transaction(async (tx) => {
      const [lockedUser] = await tx
        .select({
          id: users.id,
          allowMultipleSessions: users.allowMultipleSessions,
          isActive: users.isActive,
        })
        .from(users)
        .where(eq(users.id, userId))
        .for('update')
        .limit(1);
      if (!lockedUser?.isActive) {
        throw new UnauthorizedException('User account is unavailable');
      }

      await tx
        .delete(authLoginChallenges)
        .where(eq(authLoginChallenges.userId, userId));
      const [activeSession] = await tx
        .select({ id: sessions.id })
        .from(sessions)
        .where(
          and(eq(sessions.userId, userId), gt(sessions.expiresAt, new Date())),
        )
        .limit(1);

      if (!activeSession || lockedUser.allowMultipleSessions) {
        const sessionToken = generateSessionToken();
        await tx.insert(sessions).values({
          userId,
          tokenHash: hashSessionToken(sessionToken),
          expiresAt: new Date(Date.now() + SESSION_TTL_MS),
        });
        return { kind: 'session' as const, sessionToken };
      }

      await tx.insert(authLoginChallenges).values({
        id: challengeId,
        userId,
        pendingTokenHash: hashSessionToken(pendingSessionToken),
        status: 'pending',
        expiresAt,
        createdAt: new Date(),
      });
      return { kind: 'challenge' as const, challengeId, expiresAt };
    });

    if (result.kind === 'session') {
      return { user, sessionToken: result.sessionToken };
    }

    return {
      requiresApproval: true,
      challengeId: result.challengeId,
      pendingSessionToken,
      expiresAt: result.expiresAt,
    };
  }

  async getLoginApprovalStatus(
    challengeId: string | null,
    pendingSessionToken: string | null,
  ): Promise<
    | { status: 'pending' | 'denied' | 'expired'; expiresAt: Date | null }
    | { status: 'approved'; user: PublicUser }
  > {
    if (!challengeId || !pendingSessionToken) {
      return { status: 'expired', expiresAt: null };
    }

    const [record] = await this.requireDb()
      .select({
        userId: authLoginChallenges.userId,
        pendingTokenHash: authLoginChallenges.pendingTokenHash,
        status: authLoginChallenges.status,
        expiresAt: authLoginChallenges.expiresAt,
      })
      .from(authLoginChallenges)
      .where(eq(authLoginChallenges.id, challengeId))
      .limit(1);
    if (
      !record ||
      record.pendingTokenHash !== hashSessionToken(pendingSessionToken)
    ) {
      return { status: 'expired', expiresAt: null };
    }

    if (record.status === 'denied') {
      return { status: 'denied', expiresAt: record.expiresAt };
    }
    if (record.status === 'pending') {
      return record.expiresAt.getTime() <= Date.now()
        ? { status: 'expired', expiresAt: record.expiresAt }
        : { status: 'pending', expiresAt: record.expiresAt };
    }

    if (record.status !== 'approved' && record.status !== 'claimed') {
      return { status: 'expired', expiresAt: record.expiresAt };
    }

    const claimedUserId = await this.requireDb().transaction(async (tx) => {
      const [lockedUser] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, record.userId))
        .for('update')
        .limit(1);
      if (!lockedUser) return null;

      const [challenge] = await tx
        .select({
          userId: authLoginChallenges.userId,
          pendingTokenHash: authLoginChallenges.pendingTokenHash,
          status: authLoginChallenges.status,
        })
        .from(authLoginChallenges)
        .where(eq(authLoginChallenges.id, challengeId))
        .for('update')
        .limit(1);
      if (
        !challenge ||
        challenge.userId !== record.userId ||
        challenge.pendingTokenHash !== hashSessionToken(pendingSessionToken)
      ) {
        return null;
      }

      if (challenge.status === 'approved') {
        await tx.insert(sessions).values({
          userId: record.userId,
          tokenHash: challenge.pendingTokenHash,
          expiresAt: new Date(Date.now() + SESSION_TTL_MS),
        });
        await tx
          .update(authLoginChallenges)
          .set({ status: 'claimed' })
          .where(eq(authLoginChallenges.id, challengeId));
        return record.userId;
      }

      if (challenge.status !== 'claimed') return null;
      const [activeSession] = await tx
        .select({ userId: sessions.userId })
        .from(sessions)
        .where(
          and(
            eq(sessions.userId, record.userId),
            eq(sessions.tokenHash, challenge.pendingTokenHash),
            gt(sessions.expiresAt, new Date()),
          ),
        )
        .limit(1);
      return activeSession ? record.userId : null;
    });
    if (!claimedUserId) {
      return { status: 'expired', expiresAt: record.expiresAt };
    }

    const user = await this.usersService.getProfileById(claimedUserId);
    return user
      ? { status: 'approved', user }
      : { status: 'expired', expiresAt: record.expiresAt };
  }

  async sendLoginEmailCode(
    challengeId: string,
    pendingSessionToken: string,
  ): Promise<{ email: string; expiresAt: Date }> {
    const secret = this.requireLoginCodeSecret();
    if (!this.notificationsService) {
      throw new ServiceUnavailableException(
        'Gmail email delivery is not configured',
      );
    }

    const [candidate] = await this.requireDb()
      .select({
        userId: authLoginChallenges.userId,
        pendingTokenHash: authLoginChallenges.pendingTokenHash,
        status: authLoginChallenges.status,
        expiresAt: authLoginChallenges.expiresAt,
        emailCodeAttempts: authLoginChallenges.emailCodeAttempts,
        emailCodeSends: authLoginChallenges.emailCodeSends,
        emailCodeSentAt: authLoginChallenges.emailCodeSentAt,
      })
      .from(authLoginChallenges)
      .where(eq(authLoginChallenges.id, challengeId))
      .limit(1);
    if (
      !candidate ||
      candidate.pendingTokenHash !== hashSessionToken(pendingSessionToken)
    ) {
      throw new UnauthorizedException('Sign-in request is invalid or expired');
    }

    const code = generateLoginCode();
    const emailCodeHash = hashLoginCode(challengeId, code, secret);
    const now = new Date();
    const codeExpiresAt = new Date(now.getTime() + LOGIN_CODE_TTL_MS);
    await this.requireDb().transaction(async (tx) => {
      const [lockedUser] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, candidate.userId))
        .for('update')
        .limit(1);
      if (!lockedUser) {
        throw new UnauthorizedException('Sign-in request is invalid or expired');
      }

      const [challenge] = await tx
        .select({
          userId: authLoginChallenges.userId,
          pendingTokenHash: authLoginChallenges.pendingTokenHash,
          status: authLoginChallenges.status,
          expiresAt: authLoginChallenges.expiresAt,
          emailCodeAttempts: authLoginChallenges.emailCodeAttempts,
          emailCodeSends: authLoginChallenges.emailCodeSends,
          emailCodeSentAt: authLoginChallenges.emailCodeSentAt,
        })
        .from(authLoginChallenges)
        .where(eq(authLoginChallenges.id, challengeId))
        .for('update')
        .limit(1);
      if (
        !challenge ||
        challenge.userId !== candidate.userId ||
        challenge.pendingTokenHash !== hashSessionToken(pendingSessionToken) ||
        challenge.status !== 'pending' ||
        challenge.expiresAt.getTime() <= now.getTime()
      ) {
        throw new UnauthorizedException('Sign-in request is invalid or expired');
      }
      if ((challenge.emailCodeSends ?? 0) >= LOGIN_CODE_MAX_SENDS) {
        throw new HttpException(
          'Email code request limit reached. Start a new sign-in attempt.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      if ((challenge.emailCodeAttempts ?? 0) >= LOGIN_CODE_MAX_ATTEMPTS) {
        throw new HttpException(
          'Email code attempt limit reached. Start a new sign-in attempt.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      if (
        challenge.emailCodeSentAt &&
        challenge.emailCodeSentAt.getTime() + LOGIN_CODE_RESEND_DELAY_MS >
          now.getTime()
      ) {
        throw new HttpException(
          'Please wait before requesting another email code.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      await tx
        .update(authLoginChallenges)
        .set({
          emailCodeHash,
          emailCodeSends: (challenge.emailCodeSends ?? 0) + 1,
          emailCodeExpiresAt: codeExpiresAt,
          emailCodeSentAt: now,
        })
        .where(eq(authLoginChallenges.id, challengeId));
    });

    const user = await this.usersService.getProfileById(candidate.userId);
    if (!user) {
      throw new ServiceUnavailableException('User profile was not found');
    }
    try {
      await this.notificationsService.sendLoginCode(
        user.email,
        challengeId,
        code,
      );
    } catch (error) {
      await this.requireDb()
        .update(authLoginChallenges)
        .set({ emailCodeHash: null, emailCodeExpiresAt: null })
        .where(
          and(
            eq(authLoginChallenges.id, challengeId),
            eq(authLoginChallenges.emailCodeHash, emailCodeHash),
          ),
        );
      throw error;
    }

    return { email: maskEmail(user.email), expiresAt: codeExpiresAt };
  }

  async verifyLoginEmailCode(
    challengeId: string,
    pendingSessionToken: string,
    code: string,
  ): Promise<{ user: PublicUser }> {
    const secret = this.requireLoginCodeSecret();
    const db = this.requireDb();
    const [candidate] = await db
      .select({ userId: authLoginChallenges.userId })
      .from(authLoginChallenges)
      .where(eq(authLoginChallenges.id, challengeId))
      .limit(1);
    if (!candidate) {
      throw new UnauthorizedException('Invalid or expired email code');
    }

    const result = await db.transaction(async (tx) => {
      const [lockedUser] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, candidate.userId))
        .for('update')
        .limit(1);
      if (!lockedUser) return { invalid: true as const };

      const [challenge] = await tx
        .select({
          userId: authLoginChallenges.userId,
          pendingTokenHash: authLoginChallenges.pendingTokenHash,
          status: authLoginChallenges.status,
          expiresAt: authLoginChallenges.expiresAt,
          emailCodeHash: authLoginChallenges.emailCodeHash,
          emailCodeAttempts: authLoginChallenges.emailCodeAttempts,
          emailCodeExpiresAt: authLoginChallenges.emailCodeExpiresAt,
        })
        .from(authLoginChallenges)
        .where(eq(authLoginChallenges.id, challengeId))
        .for('update')
        .limit(1);
      if (
        !challenge ||
        challenge.userId !== candidate.userId ||
        challenge.pendingTokenHash !== hashSessionToken(pendingSessionToken) ||
        challenge.status !== 'pending' ||
        challenge.expiresAt.getTime() <= Date.now() ||
        !challenge.emailCodeHash ||
        !challenge.emailCodeExpiresAt
      ) {
        return { invalid: true as const };
      }

      if (challenge.emailCodeExpiresAt.getTime() <= Date.now()) {
        await tx
          .update(authLoginChallenges)
          .set({ emailCodeHash: null, emailCodeExpiresAt: null })
          .where(eq(authLoginChallenges.id, challengeId));
        return { invalid: true as const };
      }
      if (challenge.emailCodeAttempts >= LOGIN_CODE_MAX_ATTEMPTS) {
        return { limited: true as const };
      }

      if (
        !verifyLoginCode(
          challengeId,
          code,
          challenge.emailCodeHash,
          secret,
        )
      ) {
        await tx
          .update(authLoginChallenges)
          .set({ emailCodeAttempts: challenge.emailCodeAttempts + 1 })
          .where(eq(authLoginChallenges.id, challengeId));
        return { invalid: true as const };
      }

      await tx.delete(sessions).where(eq(sessions.userId, candidate.userId));
      await tx.insert(sessions).values({
        userId: candidate.userId,
        tokenHash: challenge.pendingTokenHash,
        expiresAt: new Date(Date.now() + SESSION_TTL_MS),
      });
      await tx
        .update(authLoginChallenges)
        .set({
          status: 'claimed',
          emailCodeHash: null,
          emailCodeExpiresAt: null,
        })
        .where(eq(authLoginChallenges.id, challengeId));
      return { invalid: false as const, userId: candidate.userId };
    });

    if ('limited' in result) {
      throw new HttpException(
        'Too many incorrect email codes. Request a new code.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (result.invalid) {
      throw new UnauthorizedException('Invalid or expired email code');
    }

    const user = await this.usersService.getProfileById(result.userId);
    if (!user) {
      throw new ServiceUnavailableException('User profile was not found');
    }
    return { user };
  }

  async getPendingLoginRequests(
    userId: string,
  ): Promise<{ challengeId: string; createdAt: Date }[]> {
    return this.requireDb()
      .select({
        challengeId: authLoginChallenges.id,
        createdAt: authLoginChallenges.createdAt,
      })
      .from(authLoginChallenges)
      .where(
        and(
          eq(authLoginChallenges.userId, userId),
          eq(authLoginChallenges.status, 'pending'),
          gt(authLoginChallenges.expiresAt, new Date()),
        ),
      );
  }

  async approveLoginRequest(
    userId: string,
    approverSessionToken: string,
    challengeId: string,
  ): Promise<void> {
    await this.resolveLoginRequest(
      userId,
      approverSessionToken,
      challengeId,
      'approved',
    );
  }

  async denyLoginRequest(
    userId: string,
    approverSessionToken: string,
    challengeId: string,
  ): Promise<void> {
    await this.resolveLoginRequest(
      userId,
      approverSessionToken,
      challengeId,
      'denied',
    );
  }

  private async resolveLoginRequest(
    userId: string,
    approverSessionToken: string,
    challengeId: string,
    decision: 'approved' | 'denied',
  ): Promise<void> {
    const [candidate] = await this.requireDb()
      .select({ userId: authLoginChallenges.userId })
      .from(authLoginChallenges)
      .where(eq(authLoginChallenges.id, challengeId))
      .limit(1);
    if (!candidate || candidate.userId !== userId) {
      throw new ConflictException('Sign-in request is no longer available');
    }

    await this.requireDb().transaction(async (tx) => {
      const [lockedUser] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, userId))
        .for('update')
        .limit(1);
      if (!lockedUser) throw new UnauthorizedException('Account not found');

      const [challenge] = await tx
        .select({
          userId: authLoginChallenges.userId,
          pendingTokenHash: authLoginChallenges.pendingTokenHash,
          status: authLoginChallenges.status,
          expiresAt: authLoginChallenges.expiresAt,
        })
        .from(authLoginChallenges)
        .where(eq(authLoginChallenges.id, challengeId))
        .for('update')
        .limit(1);
      if (
        !challenge ||
        challenge.userId !== userId ||
        challenge.status !== 'pending' ||
        challenge.expiresAt.getTime() <= Date.now()
      ) {
        throw new ConflictException('Sign-in request is no longer available');
      }

      const [activeSession] = await tx
        .select({ id: sessions.id })
        .from(sessions)
        .where(
          and(
            eq(sessions.userId, userId),
            eq(sessions.tokenHash, hashSessionToken(approverSessionToken)),
            gt(sessions.expiresAt, new Date()),
          ),
        )
        .limit(1);
      if (!activeSession) {
        throw new UnauthorizedException('Current session is no longer active');
      }

      if (decision === 'approved') {
        await tx.delete(sessions).where(eq(sessions.userId, userId));
      }
      await tx
        .update(authLoginChallenges)
        .set({ status: decision })
        .where(eq(authLoginChallenges.id, challengeId));
    });
  }

  async cancelLoginRequest(
    challengeId: string | null,
    pendingSessionToken: string | null,
  ): Promise<void> {
    if (!challengeId || !pendingSessionToken) return;
    await this.requireDb()
      .delete(authLoginChallenges)
      .where(
        and(
          eq(authLoginChallenges.id, challengeId),
          eq(
            authLoginChallenges.pendingTokenHash,
            hashSessionToken(pendingSessionToken),
          ),
          inArray(authLoginChallenges.status, ['pending', 'denied']),
        ),
      );
  }

  async getSessionUser(token: string): Promise<UserSummary | null> {
    const tokenHash = hashSessionToken(token);
    const [row] = await this.requireDb()
      .select({
        userId: sessions.userId,
        expiresAt: sessions.expiresAt,
      })
      .from(sessions)
      .where(
        and(
          eq(sessions.tokenHash, tokenHash),
          gt(sessions.expiresAt, new Date()),
        ),
      )
      .limit(1);

    if (!row) {
      await this.redisService?.deleteSession(tokenHash);
      return null;
    }

    const cached = await this.redisService?.getSession<UserSummary>(tokenHash);
    if (cached?.id === row.userId) {
      return this.usersService.findActiveById(cached.id);
    }

    const remainingSeconds = Math.floor(
      (row.expiresAt.getTime() - Date.now()) / 1000,
    );
    const user = await this.usersService.findActiveById(row.userId);
    if (!user) return null;
    if (remainingSeconds > 0) {
      await this.redisService?.setSession(
        tokenHash,
        user,
        Math.min(SESSION_CACHE_TTL_SECONDS, remainingSeconds),
      );
    }
    return user;
  }

  async logout(token: string): Promise<void> {
    const tokenHash = hashSessionToken(token);
    await this.requireDb()
      .delete(sessions)
      .where(eq(sessions.tokenHash, tokenHash));
    await this.redisService?.deleteSession(tokenHash);
  }

  async revokeUserSessions(userId: string): Promise<void> {
    const revoked = await this.requireDb()
      .delete(sessions)
      .where(eq(sessions.userId, userId))
      .returning({ tokenHash: sessions.tokenHash });
    const redisService = this.redisService;
    if (!redisService) return;
    await Promise.all(
      revoked.map(({ tokenHash }) => redisService.deleteSession(tokenHash)),
    );
  }

  getGoogleAuthUrl(): string {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const redirectUri = process.env.GOOGLE_CALLBACK_URL;
    if (!clientId || !redirectUri) {
      throw new ServiceUnavailableException('Google OAuth is not configured');
    }
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      prompt: 'select_account',
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  async handleGoogleCallback(code: string): Promise<AuthLoginOutcome> {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    const redirectUri = process.env.GOOGLE_CALLBACK_URL;
    if (!clientId || !clientSecret || !redirectUri) {
      throw new ServiceUnavailableException('Google OAuth is not configured');
    }

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    if (!tokenRes.ok) {
      const errBody = (await tokenRes.json().catch(() => ({}))) as {
        error?: string;
        error_description?: string;
      };
      throw new UnauthorizedException(
        errBody.error_description ??
          errBody.error ??
          'Google token exchange failed',
      );
    }
    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) {
      throw new UnauthorizedException('Missing Google access token');
    }

    const profileRes = await fetch(
      'https://www.googleapis.com/oauth2/v2/userinfo',
      { headers: { Authorization: `Bearer ${tokenData.access_token}` } },
    );
    if (!profileRes.ok) {
      throw new UnauthorizedException('Failed to fetch Google profile');
    }
    const profile = (await profileRes.json()) as {
      id?: string;
      email?: string;
      name?: string;
    };
    if (!profile.id || !profile.email) {
      throw new UnauthorizedException('Incomplete Google profile');
    }

    const db = this.requireDb();
    const [linked] = await db
      .select({ userId: oauthAccounts.userId })
      .from(oauthAccounts)
      .where(
        and(
          eq(oauthAccounts.provider, 'google'),
          eq(oauthAccounts.providerAccountId, profile.id),
        ),
      )
      .limit(1);

    let user: UserSummary | null = linked
      ? await this.usersService.findById(linked.userId)
      : await this.usersService.findByEmail(profile.email);

    if (!user) {
      user = await this.usersService.createUser({
        email: profile.email,
        fullName: profile.name ?? profile.email.split('@')[0],
        passwordHash: null,
      });
    }

    if (!linked) {
      await db
        .insert(oauthAccounts)
        .values({
          userId: user.id,
          provider: 'google',
          providerAccountId: profile.id,
        })
        .onConflictDoNothing();
    }

    const publicUser = await this.usersService.getProfileById(user.id);
    if (!publicUser) {
      throw new ServiceUnavailableException('User profile was not found');
    }
    void this.notificationsService
      ?.sendWelcomeEmail(user.id)
      .catch(() => undefined);
    return this.beginLogin(user.id, publicUser);
  }
}
