import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import { ContentController } from '../content/content.controller.js';
import { StaffRolesController } from './staff-roles.controller.js';
import { RolesGuard } from './roles.guard.js';

function createContext(user: { id: string; role: string }) {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  };
}

describe('RolesGuard', () => {
  it('allows Admin to manage content without a capability lookup', async () => {
    const reflector = {
      getAllAndMerge: (key: string) =>
        key === 'roles'
          ? ['admin']
          : key === 'capabilities'
            ? ['content.manage']
            : [],
    };
    const authorization = {
      hasAllCapabilities: vi.fn().mockResolvedValue(false),
      hasAnyCapability: vi.fn().mockResolvedValue(false),
    };
    const guard = new RolesGuard(reflector as never, authorization as never);

    await expect(
      guard.canActivate(
        createContext({ id: 'admin1', role: 'admin' }) as never,
      ),
    ).resolves.toBe(true);
    expect(authorization.hasAllCapabilities).not.toHaveBeenCalled();
  });

  it('allows a custom Staff Role when it grants every required capability', async () => {
    const reflector = {
      getAllAndMerge: (key: string) =>
        key === 'roles'
          ? ['admin']
          : key === 'capabilities'
            ? ['content.manage']
            : [],
    };
    const authorization = {
      hasAllCapabilities: vi.fn().mockResolvedValue(true),
      hasAnyCapability: vi.fn().mockResolvedValue(false),
    };
    const guard = new RolesGuard(reflector as never, authorization as never);

    await expect(
      guard.canActivate(
        createContext({ id: 'staff1', role: 'reviewee' }) as never,
      ),
    ).resolves.toBe(true);
    expect(authorization.hasAllCapabilities).toHaveBeenCalledWith(
      'staff1',
      'reviewee',
      ['content.manage'],
    );
  });

  it('allows a custom Instructor Staff Role to access content by capability', async () => {
    const guard = new RolesGuard(new Reflector(), {
      hasAllCapabilities: vi.fn().mockResolvedValue(true),
      hasAnyCapability: vi.fn().mockResolvedValue(false),
    } as never);
    const context = {
      // Nest stores route metadata on the unbound prototype handler.
      // oxlint-disable-next-line typescript/unbound-method
      getHandler: () => ContentController.prototype.createLesson,
      getClass: () => ContentController,
      switchToHttp: () => ({
        getRequest: () => ({ user: { id: 'instructor-user', role: 'reviewee' } }),
      }),
    } as never;

    await expect(guard.canActivate(context)).resolves.toBe(true);
  });

  it('does not allow custom Staff Roles to manage Staff Roles', async () => {
    const guard = new RolesGuard(new Reflector(), {
      hasAllCapabilities: vi.fn().mockResolvedValue(true),
      hasAnyCapability: vi.fn().mockResolvedValue(true),
    } as never);
    const context = {
      // Nest stores route metadata on the unbound prototype handler.
      // oxlint-disable-next-line typescript/unbound-method
      getHandler: () => StaffRolesController.prototype.createRole,
      getClass: () => StaffRolesController,
      switchToHttp: () => ({
        getRequest: () => ({ user: { id: 'staff-user', role: 'reviewee' } }),
      }),
    } as never;

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('rejects a user without the required role or capabilities', async () => {
    const reflector = {
      getAllAndMerge: (key: string) =>
        key === 'roles'
          ? ['admin']
          : key === 'capabilities'
            ? ['payments.review_proofs']
            : [],
    };
    const authorization = {
      hasAllCapabilities: vi.fn().mockResolvedValue(false),
      hasAnyCapability: vi.fn().mockResolvedValue(false),
    };
    const guard = new RolesGuard(reflector as never, authorization as never);

    await expect(
      guard.canActivate(
        createContext({ id: 'reviewee1', role: 'reviewee' }) as never,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('accepts any one of the alternate capabilities declared for an endpoint', async () => {
    const reflector = {
      getAllAndMerge: (key: string) =>
        key === 'any-capabilities'
          ? ['payments.view_proofs', 'payments.review_proofs']
          : [],
    };
    const authorization = {
      hasAllCapabilities: vi.fn().mockResolvedValue(false),
      hasAnyCapability: vi.fn().mockResolvedValue(true),
    };
    const guard = new RolesGuard(reflector as never, authorization as never);

    await expect(
      guard.canActivate(
        createContext({ id: 'staff1', role: 'reviewee' }) as never,
      ),
    ).resolves.toBe(true);
    expect(authorization.hasAnyCapability).toHaveBeenCalledWith(
      'staff1',
      'reviewee',
      ['payments.view_proofs', 'payments.review_proofs'],
    );
  });
});
