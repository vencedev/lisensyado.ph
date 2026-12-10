import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { RateLimit, RateLimitGuard } from '../../infra/redis/rate-limit.guard.js';
import { getCookieValue } from './auth.crypto.js';
import { AuthUserDto, LoginDto, RegisterDto } from './auth.dto.js';
import { AuthService } from './auth.service.js';
import { type AuthenticatedRequest, SessionGuard } from './session.guard.js';
import { UsersService } from '../users/users.service.js';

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

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly usersService: UsersService,
  ) {}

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

  // route: POST /auth/login -> rate limit -> validate DTO -> AuthService.login -> set HttpOnly session cookie -> 200 AuthUserDto
  @Post('login')
  @UseGuards(RateLimitGuard)
  @RateLimit({ keyPrefix: 'auth:login', limit: 10, windowSeconds: 60 })
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: AuthUserDto })
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthUserDto> {
    const { user, sessionToken } = await this.authService.login(dto);
    setSessionCookie(res, sessionToken);
    return user;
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
    const { user, sessionToken } =
      await this.authService.handleGoogleCallback(code);
    setSessionCookie(res, sessionToken);
    res.redirect(
      user.role === 'admin' ? `${webOrigin}/admin/payments` : webOrigin,
    );
  }
}
