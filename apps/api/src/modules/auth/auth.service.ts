import {
  ConflictException,
  Inject,
  Injectable,
  Optional,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { and, eq, gt } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../db/db.module.js';
import type { Database } from '../../db/index.js';
import { oauthAccounts, sessions } from '../../db/schema.js';
import { RedisService } from '../../infra/redis/redis.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import {
  UsersService,
  type PublicUser,
  type UserSummary,
} from '../users/users.service.js';
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from './auth.crypto.js';
import type { LoginDto, RegisterDto } from './auth.dto.js';

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SESSION_CACHE_TTL_SECONDS = 300;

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

  async login(
    dto: LoginDto,
  ): Promise<{ user: PublicUser; sessionToken: string }> {
    const existing = await this.usersService.findByEmail(dto.email);
    if (
      !existing?.passwordHash ||
      !verifyPassword(dto.password, existing.passwordHash)
    ) {
      throw new UnauthorizedException('Invalid email or password');
    }
    const user = await this.usersService.getProfileById(existing.id);
    if (!user) throw new UnauthorizedException('Invalid email or password');
    const sessionToken = await this.createSession(existing.id);
    return {
      user,
      sessionToken,
    };
  }

  async getSessionUser(token: string): Promise<UserSummary | null> {
    const tokenHash = hashSessionToken(token);
    const cached = await this.redisService?.getSession<UserSummary>(tokenHash);
    if (cached) {
      return this.usersService.findById(cached.id);
    }

    const [row] = await this.requireDb()
      .select({
        userId: sessions.userId,
        expiresAt: sessions.expiresAt,
      })
      .from(sessions)
      .where(
        and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, new Date())),
      )
      .limit(1);

    if (!row) return null;

    const remainingSeconds = Math.floor(
      (row.expiresAt.getTime() - Date.now()) / 1000,
    );
    const user = await this.usersService.findById(row.userId);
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

  async handleGoogleCallback(
    code: string,
  ): Promise<{ user: PublicUser; sessionToken: string }> {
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

    const sessionToken = await this.createSession(user.id);
    const publicUser = await this.usersService.getProfileById(user.id);
    if (!publicUser) {
      throw new ServiceUnavailableException('User profile was not found');
    }
    void this.notificationsService
      ?.sendWelcomeEmail(user.id)
      .catch(() => undefined);
    return { user: publicUser, sessionToken };
  }
}
