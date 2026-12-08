import { BadRequestException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AdminController } from './admin.controller.js';

describe('AdminController', () => {
  it('prevents an admin from demoting themselves', async () => {
    const controller = new AdminController({} as never);
    await expect(
      controller.updateUserRole(
        { user: { id: 'u1', email: 'a@b.com', fullName: 'A', role: 'admin' } } as never,
        'u1',
        { role: 'reviewee' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('throws NotFoundException when updating a missing user', async () => {
    const usersService = { updateRole: vi.fn().mockResolvedValue(null) };
    const controller = new AdminController(usersService as never);
    await expect(
      controller.updateUserRole(
        { user: { id: 'u1', email: 'a@b.com', fullName: 'A', role: 'admin' } } as never,
        'u2',
        { role: 'instructor' },
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
