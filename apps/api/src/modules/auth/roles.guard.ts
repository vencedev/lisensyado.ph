import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  applyDecorators,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiExtension } from '@nestjs/swagger';
import type { AuthenticatedRequest } from './session.guard.js';
import type { CapabilityKey } from './authorization.constants.js';
import { AuthorizationService } from './authorization.service.js';

export const ROLES_KEY = 'roles';
export const CAPABILITIES_KEY = 'capabilities';
export const ANY_CAPABILITIES_KEY = 'any-capabilities';
export const RequireRoles = (...roles: string[]) =>
  applyDecorators(
    SetMetadata(ROLES_KEY, roles),
    ApiExtension('x-required-roles', roles),
  );
export const RequireCapabilities = (...capabilities: CapabilityKey[]) =>
  applyDecorators(
    SetMetadata(CAPABILITIES_KEY, capabilities),
    ApiExtension('x-required-capabilities', capabilities),
  );
export const RequireAnyCapabilities = (...capabilities: CapabilityKey[]) =>
  applyDecorators(
    SetMetadata(ANY_CAPABILITIES_KEY, capabilities),
    ApiExtension('x-any-required-capabilities', capabilities),
  );

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authorizationService: AuthorizationService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const requiredRoles =
      this.reflector.getAllAndMerge<string[]>(ROLES_KEY, targets) ?? [];
    const requiredCapabilities =
      this.reflector.getAllAndMerge<CapabilityKey[]>(
        CAPABILITIES_KEY,
        targets,
      ) ?? [];
    const anyCapabilities =
      this.reflector.getAllAndMerge<CapabilityKey[]>(
        ANY_CAPABILITIES_KEY,
        targets,
      ) ?? [];
    if (
      requiredRoles.length === 0 &&
      requiredCapabilities.length === 0 &&
      anyCapabilities.length === 0
    ) {
      return true;
    }

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!req.user) {
      throw new ForbiddenException('Insufficient role permissions');
    }
    if (requiredRoles.includes(req.user.role)) return true;
    if (
      requiredCapabilities.length > 0 &&
      (await this.authorizationService.hasAllCapabilities(
        req.user.id,
        req.user.role,
        requiredCapabilities,
      ))
    ) {
      return true;
    }
    if (
      anyCapabilities.length > 0 &&
      (await this.authorizationService.hasAnyCapability(
        req.user.id,
        req.user.role,
        anyCapabilities,
      ))
    ) {
      return true;
    }
    throw new ForbiddenException('Insufficient role permissions');
  }
}
