import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { UserSummary } from '../users/users.service.js';
import { getCookieValue } from './auth.crypto.js';
import { AuthService } from './auth.service.js';

export type AuthenticatedRequest = Request & { user: UserSummary };

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = getCookieValue(req.headers.cookie, 'session');
    if (!token) {
      throw new UnauthorizedException('Missing session cookie');
    }
    const user = await this.authService.getSessionUser(token);
    if (!user) {
      throw new UnauthorizedException('Invalid or expired session');
    }
    req.user = user;
    return true;
  }
}
