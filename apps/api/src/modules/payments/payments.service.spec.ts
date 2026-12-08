import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { PaymentsService } from './payments.service.js';

describe('PaymentsService', () => {
  it('rejects non-admin users from reviewing payment proofs', async () => {
    const service = new PaymentsService({} as never, {} as never);
    await expect(
      service.reviewProof('u1', 'reviewee', 'p1', 'approve'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects unsupported image content types for proof upload URLs', async () => {
    const service = new PaymentsService({} as never, {} as never);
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
    const service = new PaymentsService(fakeDb as never, {} as never);

    await expect(
      service.reviewProof('admin1', 'admin', 'pr1', 'approve'),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects non-admin access to admin support threads', async () => {
    const service = new PaymentsService({} as never, {} as never);
    await expect(service.listAdminThreads('reviewee')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(
      service.replyToThread('u1', 'reviewee', 't1', 'hi'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
