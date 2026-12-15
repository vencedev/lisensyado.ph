import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { PaymentsService } from './payments.service.js';

describe('PaymentsService', () => {
  const denyAuthorization = {
    hasAllCapabilities: async () => false,
    hasAnyCapability: async () => false,
  };
  const allowAuthorization = {
    hasAllCapabilities: async () => true,
    hasAnyCapability: async () => true,
  };

  it('rejects non-admin users from reviewing payment proofs', async () => {
    const service = new PaymentsService(
      {} as never,
      {} as never,
      denyAuthorization as never,
    );
    await expect(
      service.reviewProof('u1', 'reviewee', 'p1', 'approve'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects unsupported image content types for proof upload URLs', async () => {
    const service = new PaymentsService(
      {} as never,
      {} as never,
      denyAuthorization as never,
    );
    await expect(
      service.createProofUploadUrl('u1', 'application/pdf'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects double-reviewing an already approved payment proof', async () => {
    const fakeTx = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: () =>
              Promise.resolve([
                { id: 'pr1', status: 'approved', planId: 'pl1' },
              ]),
          }),
        }),
      }),
    };
    const fakeDb = {
      transaction: (cb: (tx: typeof fakeTx) => Promise<void>) => cb(fakeTx),
    };
    const service = new PaymentsService(
      fakeDb as never,
      {} as never,
      allowAuthorization as never,
    );

    await expect(
      service.reviewProof('admin1', 'admin', 'pr1', 'approve'),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects non-admin access to admin support threads', async () => {
    const service = new PaymentsService(
      {} as never,
      {} as never,
      denyAuthorization as never,
    );
    await expect(
      service.listAdminThreads('u1', 'reviewee'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.replyToThread('u1', 'reviewee', 't1', 'hi'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('uses the required capability for Admin proof review authorization', async () => {
    const authorization = {
      hasAllCapabilities: vi.fn().mockResolvedValue(true),
    };
    const fakeTx = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: () =>
              Promise.resolve([
                { id: 'proof1', status: 'approved', planId: 'plan1' },
              ]),
          }),
        }),
      }),
    };
    const fakeDb = {
      transaction: (callback: (tx: typeof fakeTx) => Promise<void>) =>
        callback(fakeTx),
    };
    const service = new PaymentsService(
      fakeDb as never,
      {} as never,
      authorization as never,
    );

    await expect(
      service.reviewProof('staff1', 'reviewee', 'proof1', 'approve'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(authorization.hasAllCapabilities).toHaveBeenCalledWith(
      'staff1',
      'reviewee',
      ['payments.review_proofs'],
    );
  });
});
