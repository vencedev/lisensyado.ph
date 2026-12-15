import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiExtraModels,
  ApiOkResponse,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import {
  RateLimit,
  RateLimitGuard,
} from '../../infra/redis/rate-limit.guard.js';
import { getCookieValue } from './auth.crypto.js';
import {
  AuthUserDto,
  AuthErrorDto,
  LoginApprovalChallengeDto,
  LoginApprovalStatusDto,
  LoginDto,
  LoginEmailCodeSentDto,
  PendingLoginRequestDto,
  RegisterDto,
  ResolveLoginRequestDto,
  VerifyLoginEmailCodeDto,
} from './auth.dto.js';
import { AuthService, type AuthLoginOutcome } from './auth.service.js';
import { type AuthenticatedRequest, SessionGuard } from './session.guard.js';
import { UsersService } from '../users/users.service.js';
import { AuthorizationService } from './authorization.service.js';
import { UserPortalAccessDto } from './staff-roles.dto.js';

const COOKIE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function setSessionCookie(res: Response, token: string) {
  res.cookie('session', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: COOKIE_MAX_AGE_MS,
  });
}

function setPendingLoginCookies(
  res: Response,
  challengeId: string,
  pendingSessionToken: string,
) {
  res.cookie('auth_challenge', challengeId, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: COOKIE_MAX_AGE_MS,
  });
  res.cookie('pending_session', pendingSessionToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: COOKIE_MAX_AGE_MS,
  });
}

function clearPendingLoginCookies(res: Response) {
  res.clearCookie('auth_challenge', { path: '/' });
  res.clearCookie('pending_session', { path: '/' });
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly usersService: UsersService,
    private readonly authorizationService: AuthorizationService,
  ) {}

  @Get('portal-access')
  @UseGuards(SessionGuard)
  @ApiCookieAuth('session')
  @ApiOkResponse({ type: UserPortalAccessDto })
  async getPortalAccess(
    @Req() req: AuthenticatedRequest,
  ): Promise<UserPortalAccessDto> {
    return this.authorizationService.getPortalAccess(
      req.user.id,
      req.user.role,
    );
  }

  // route: POST /auth/register -> rate limit -> validate DTO -> AuthService.register -> set HttpOnly session cookie -> 201 AuthUserDto
  @Post('register')
  @UseGuards(RateLimitGuard)
  @RateLimit({ keyPrefix: 'auth:register', limit: 5, windowSeconds: 60 })
  @ApiCreatedResponse({ type: AuthUserDto })
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthUserDto> {
    const { user, sessionToken } = await this.authService.register(dto);
    setSessionCookie(res, sessionToken);
    return user;
  }

  // route: POST /auth/login -> validate credentials -> start an approval request or create a session
  @Post('login')
  @UseGuards(RateLimitGuard)
  @RateLimit({ keyPrefix: 'auth:login', limit: 10, windowSeconds: 60 })
  @HttpCode(HttpStatus.OK)
  @ApiExtraModels(AuthUserDto, LoginApprovalChallengeDto)
  @ApiOkResponse({
    schema: {
      oneOf: [
        { $ref: getSchemaPath(AuthUserDto) },
        { $ref: getSchemaPath(LoginApprovalChallengeDto) },
      ],
    },
  })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, type: AuthErrorDto })
  @ApiResponse({ status: HttpStatus.TOO_MANY_REQUESTS, type: AuthErrorDto })
  @ApiResponse({
    status: HttpStatus.SERVICE_UNAVAILABLE,
    type: AuthErrorDto,
  })
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthUserDto | LoginApprovalChallengeDto> {
    const outcome = await this.authService.login(dto);
    if ('requiresApproval' in outcome) {
      setPendingLoginCookies(
        res,
        outcome.challengeId,
        outcome.pendingSessionToken,
      );
      return {
        requiresApproval: true,
        expiresAt: outcome.expiresAt.toISOString(),
      };
    }
    clearPendingLoginCookies(res);
    setSessionCookie(res, outcome.sessionToken);
    return outcome.user;
  }

  @Get('login/status')
  @UseGuards(RateLimitGuard)
  @RateLimit({ keyPrefix: 'auth:login:status', limit: 30, windowSeconds: 60 })
  @Header('Cache-Control', 'no-store')
  @ApiCookieAuth('auth_challenge')
  @ApiCookieAuth('pending_session')
  @ApiExtraModels(AuthUserDto, LoginApprovalStatusDto)
  @ApiOkResponse({
    schema: {
      oneOf: [
        { $ref: getSchemaPath(AuthUserDto) },
        { $ref: getSchemaPath(LoginApprovalStatusDto) },
      ],
    },
  })
  @ApiResponse({ status: HttpStatus.TOO_MANY_REQUESTS, type: AuthErrorDto })
  async loginStatus(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthUserDto | LoginApprovalStatusDto> {
    const challengeId = getCookieValue(req.headers.cookie, 'auth_challenge');
    const pendingSessionToken = getCookieValue(
      req.headers.cookie,
      'pending_session',
    );
    const status = await this.authService.getLoginApprovalStatus(
      challengeId,
      pendingSessionToken,
    );
    if (status.status === 'approved') {
      if (!pendingSessionToken) {
        throw new UnauthorizedException('Missing pending session');
      }
      clearPendingLoginCookies(res);
      setSessionCookie(res, pendingSessionToken);
      return status.user;
    }
    if (status.status === 'expired') {
      clearPendingLoginCookies(res);
    }
    return {
      status: status.status,
      expiresAt: status.expiresAt?.toISOString() ?? null,
    };
  }

  @Post('login/cancel')
  @UseGuards(RateLimitGuard)
  @RateLimit({ keyPrefix: 'auth:login:cancel', limit: 10, windowSeconds: 60 })
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth('auth_challenge')
  @ApiCookieAuth('pending_session')
  async cancelLogin(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.authService.cancelLoginRequest(
      getCookieValue(req.headers.cookie, 'auth_challenge'),
      getCookieValue(req.headers.cookie, 'pending_session'),
    );
    clearPendingLoginCookies(res);
  }

  @Post('login/email-code')
  @UseGuards(RateLimitGuard)
  @RateLimit({
    keyPrefix: 'auth:login:email-code',
    limit: 3,
    windowSeconds: 60,
  })
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiCookieAuth('auth_challenge')
  @ApiCookieAuth('pending_session')
  @ApiOkResponse({ type: LoginEmailCodeSentDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, type: AuthErrorDto })
  @ApiResponse({ status: HttpStatus.TOO_MANY_REQUESTS, type: AuthErrorDto })
  @ApiResponse({ status: HttpStatus.SERVICE_UNAVAILABLE, type: AuthErrorDto })
  async sendLoginEmailCode(
    @Req() req: Request,
  ): Promise<LoginEmailCodeSentDto> {
    const challengeId = getCookieValue(req.headers.cookie, 'auth_challenge');
    const pendingSessionToken = getCookieValue(
      req.headers.cookie,
      'pending_session',
    );
    if (!challengeId || !pendingSessionToken) {
      throw new UnauthorizedException('Missing pending sign-in request');
    }
    const result = await this.authService.sendLoginEmailCode(
      challengeId,
      pendingSessionToken,
    );
    return {
      email: result.email,
      expiresAt: result.expiresAt.toISOString(),
    };
  }

  @Post('login/email-code/verify')
  @UseGuards(RateLimitGuard)
  @RateLimit({
    keyPrefix: 'auth:login:email-code:verify',
    limit: 10,
    windowSeconds: 60,
  })
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiCookieAuth('auth_challenge')
  @ApiCookieAuth('pending_session')
  @ApiOkResponse({ type: AuthUserDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, type: AuthErrorDto })
  @ApiResponse({ status: HttpStatus.TOO_MANY_REQUESTS, type: AuthErrorDto })
  @ApiResponse({ status: HttpStatus.SERVICE_UNAVAILABLE, type: AuthErrorDto })
  async verifyLoginEmailCode(
    @Body() dto: VerifyLoginEmailCodeDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthUserDto> {
    const challengeId = getCookieValue(req.headers.cookie, 'auth_challenge');
    const pendingSessionToken = getCookieValue(
      req.headers.cookie,
      'pending_session',
    );
    if (!challengeId || !pendingSessionToken) {
      throw new UnauthorizedException('Missing pending sign-in request');
    }
    const { user } = await this.authService.verifyLoginEmailCode(
      challengeId,
      pendingSessionToken,
      dto.code,
    );
    clearPendingLoginCookies(res);
    setSessionCookie(res, pendingSessionToken);
    return user;
  }

  @Get('login/requests')
  @UseGuards(SessionGuard, RateLimitGuard)
  @RateLimit({ keyPrefix: 'auth:login:requests', limit: 30, windowSeconds: 60 })
  @ApiCookieAuth('session')
  @ApiOkResponse({ type: PendingLoginRequestDto, isArray: true })
  async pendingLoginRequests(
    @Req() req: AuthenticatedRequest,
  ): Promise<{ challengeId: string; createdAt: Date }[]> {
    return this.authService.getPendingLoginRequests(req.user.id);
  }

  @Post('login/approve')
  @UseGuards(SessionGuard, RateLimitGuard)
  @RateLimit({ keyPrefix: 'auth:login:resolve', limit: 10, windowSeconds: 60 })
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth('session')
  @ApiResponse({ status: HttpStatus.CONFLICT, type: AuthErrorDto })
  async approveLogin(
    @Body() dto: ResolveLoginRequestDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const sessionToken = getCookieValue(req.headers.cookie, 'session');
    if (!sessionToken)
      throw new UnauthorizedException('Missing session cookie');
    await this.authService.approveLoginRequest(
      req.user.id,
      sessionToken,
      dto.challengeId,
    );
    res.clearCookie('session', { path: '/' });
  }

  @Post('login/deny')
  @UseGuards(SessionGuard, RateLimitGuard)
  @RateLimit({ keyPrefix: 'auth:login:resolve', limit: 10, windowSeconds: 60 })
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth('session')
  @ApiResponse({ status: HttpStatus.CONFLICT, type: AuthErrorDto })
  async denyLogin(
    @Body() dto: ResolveLoginRequestDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<void> {
    const sessionToken = getCookieValue(req.headers.cookie, 'session');
    if (!sessionToken)
      throw new UnauthorizedException('Missing session cookie');
    await this.authService.denyLoginRequest(
      req.user.id,
      sessionToken,
      dto.challengeId,
    );
  }

  // route: POST /auth/logout -> read session cookie -> delete session -> clear cookie -> 204
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const token = getCookieValue(req.headers.cookie, 'session');
    if (token) {
      await this.authService.logout(token);
    }
    res.clearCookie('session', { path: '/' });
  }

  // route: GET /auth/me -> SessionGuard -> resolve the current profile -> 200 AuthUserDto
  @Get('me')
  @UseGuards(SessionGuard)
  @ApiCookieAuth('session')
  @ApiOkResponse({ type: AuthUserDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, type: AuthErrorDto })
  async me(@Req() req: AuthenticatedRequest): Promise<AuthUserDto> {
    const user = await this.usersService.getProfileById(req.user.id);
    if (!user) {
      throw new UnauthorizedException('User profile was not found');
    }
    return user;
  }

  // route: GET /auth/google -> redirect to Google OAuth consent screen
  @Get('google')
  googleRedirect(@Res() res: Response): void {
    res.redirect(this.authService.getGoogleAuthUrl());
  }

  // route: GET /auth/google/callback -> exchange code -> upsert user/oauth -> set cookie -> redirect to web
  @Get('google/callback')
  async googleCallback(
    @Query('code') code: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const webOrigin = process.env.WEB_ORIGIN ?? 'http://localhost:3000';
    if (!code) {
      res.redirect(`${webOrigin}/login?error=missing_code`);
      return;
    }
    let outcome: AuthLoginOutcome;
    try {
      outcome = await this.authService.handleGoogleCallback(code);
    } catch (error) {
      if (error instanceof ServiceUnavailableException) {
        res.redirect(`${webOrigin}/login?error=login-unavailable`);
        return;
      }
      throw error;
    }
    if ('requiresApproval' in outcome) {
      setPendingLoginCookies(
        res,
        outcome.challengeId,
        outcome.pendingSessionToken,
      );
      res.redirect(`${webOrigin}/login?approval=1`);
      return;
    }
    clearPendingLoginCookies(res);
    setSessionCookie(res, outcome.sessionToken);
    res.redirect(
      outcome.user.role === 'admin' ? `${webOrigin}/admin/payments` : webOrigin,
    );
  }
}
