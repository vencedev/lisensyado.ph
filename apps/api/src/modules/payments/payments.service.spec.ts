import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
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

  it('limits payment-proof uploads to supported images up to 5 MB', async () => {
    const createPresignedUploadUrl = vi
      .fn()
      .mockResolvedValue('https://upload.test');
    const service = new PaymentsService(
      null,
      { createPresignedUploadUrl } as never,
      allowAuthorization as never,
    );

    await expect(
      service.createProofUploadUrl('u1', 'application/pdf', 100),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.createProofUploadUrl('u1', 'image/png', 5 * 1024 * 1024 + 1),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(createPresignedUploadUrl).not.toHaveBeenCalled();

    await service.createProofUploadUrl('u1', 'image/png', 1024);
    expect(createPresignedUploadUrl).toHaveBeenCalledWith(
      expect.stringMatching(/^payment-proofs\/u1\/[\w-]+\.png$/),
      'image/png',
      300,
      1024,
    );
  });

  it('rejects payment-proof upload URLs without a valid size', async () => {
    const service = new PaymentsService(
      {} as never,
      {} as never,
      denyAuthorization as never,
    );
    await expect(
      service.createProofUploadUrl('u1', 'image/jpeg', 0),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('requires exactly one valid payment method when creating a plan', async () => {
    const service = new PaymentsService(
      {} as never,
      {} as never,
      allowAuthorization as never,
    );
    const plan = {
      programId: 'program-1',
      name: 'Review Plan',
      description: 'Access to Civil Engineering review lessons.',
      pricePhp: 1200,
      durationType: 'fixed' as const,
      durationDays: 180,
    };

    await expect(
      service.createPlan('admin1', 'admin', plan),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.createPlan('admin1', 'admin', {
        ...plan,
        paymentLink: 'https://pay.example.test/plan',
        imageObjectKey: 'subscription-plan-images/image.png',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.createPlan('admin1', 'admin', {
        ...plan,
        paymentLink: 'http://pay.example.test/plan',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('requires the plan-management capability before generating image uploads', async () => {
    const service = new PaymentsService(
      {} as never,
      {} as never,
      denyAuthorization as never,
    );
    await expect(
      service.createPlanImageUploadUrl('staff1', 'reviewee', {
        contentType: 'image/png',
        contentLength: 100,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('creates a scoped payment-image upload URL for plan managers', async () => {
    const createPresignedUploadUrl = vi
      .fn()
      .mockResolvedValue('https://storage.example.test/upload');
    const service = new PaymentsService(
      {} as never,
      { createPresignedUploadUrl } as never,
      allowAuthorization as never,
    );

    const result = await service.createPlanImageUploadUrl('admin1', 'admin', {
      contentType: 'image/png',
      contentLength: 20 * 1024 * 1024,
    });

    expect(result.uploadUrl).toBe('https://storage.example.test/upload');
    expect(result.objectKey).toMatch(
      /^subscription-plan-images\/[0-9a-f-]+\.png$/i,
    );
    expect(createPresignedUploadUrl).toHaveBeenCalledWith(
      result.objectKey,
      'image/png',
      300,
      20 * 1024 * 1024,
    );
  });

  it('returns inline and attachment URLs for a subscription QR image', async () => {
    const createPresignedDownloadUrl = vi
      .fn()
      .mockImplementation(
        async (_key: string, _expiresIn: number, disposition: string) =>
          `https://storage.example.test/${disposition}`,
      );
    const fakeDb = {
      select: () => ({
        from: () => ({
          innerJoin: () => ({
            where: () =>
              Promise.resolve([
                {
                  id: 'plan-qr',
                  programId: 'program-1',
                  programCode: 'CE',
                  name: 'QR Plan',
                  description: 'QR payment plan',
                  pricePhp: 500,
                  durationType: 'fixed',
                  durationDays: 30,
                  seasonalBoardExamDate: null,
                  qrImageUrl: 'subscription-plan-images/qr.jpg',
                  paymentLink: null,
                },
              ]),
          }),
        }),
      }),
    };
    const service = new PaymentsService(
      fakeDb as never,
      { createPresignedDownloadUrl } as never,
      allowAuthorization as never,
    );

    const [plan] = await service.listPlans();

    expect(plan).toMatchObject({
      qrImageUrl: 'https://storage.example.test/inline',
      qrImageDownloadUrl: 'https://storage.example.test/attachment',
    });
    expect(createPresignedDownloadUrl).toHaveBeenNthCalledWith(
      1,
      'subscription-plan-images/qr.jpg',
      3600,
      'inline',
    );
    expect(createPresignedDownloadUrl).toHaveBeenNthCalledWith(
      2,
      'subscription-plan-images/qr.jpg',
      3600,
      'attachment',
    );
  });

  it('persists and returns an HTTPS payment-link plan', async () => {
    const insertedPlan: Record<string, unknown> = {};
    const fakeDb = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: () => Promise.resolve([{ code: 'CE' }]),
          }),
        }),
      }),
      insert: () => ({
        values: (values: Record<string, unknown>) => ({
          returning: () => {
            Object.assign(insertedPlan, values);
            return Promise.resolve([
              { id: 'plan-1', ...values, isActive: true },
            ]);
          },
        }),
      }),
    };
    const service = new PaymentsService(
      fakeDb as never,
      {} as never,
      allowAuthorization as never,
    );

    const result = await service.createPlan('admin1', 'admin', {
      programId: 'program-1',
      name: ' Review Plan ',
      description: ' Civil Engineering review access. ',
      pricePhp: 1200,
      durationType: 'fixed',
      durationDays: 180,
      paymentLink: ' https://pay.example.test/ce ',
    });

    expect(insertedPlan).toMatchObject({
      name: 'Review Plan',
      description: 'Civil Engineering review access.',
      durationType: 'fixed',
      durationDays: 180,
      paymentLink: 'https://pay.example.test/ce',
      qrImageUrl: null,
    });
    expect(result).toMatchObject({
      id: 'plan-1',
      programCode: 'CE',
      paymentLink: 'https://pay.example.test/ce',
      qrImageUrl: null,
    });
  });

  it('rejects plan creation when the uploaded payment image is missing', async () => {
    const missingImage = Object.assign(new Error('UnknownError'), {
      name: 'NotFound',
      $metadata: { httpStatusCode: 404 },
    });
    const fakeDb = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: () => Promise.resolve([{ code: 'CE' }]),
          }),
        }),
      }),
    };
    const storage = {
      getObjectMetadata: vi.fn().mockRejectedValue(missingImage),
    };
    const service = new PaymentsService(
      fakeDb as never,
      storage as never,
      allowAuthorization as never,
    );

    await expect(
      service.createPlan('admin1', 'admin', {
        programId: 'program-1',
        name: 'Review Plan',
        description: 'Access to Civil Engineering review lessons.',
        pricePhp: 1200,
        durationType: 'fixed',
        durationDays: 180,
        imageObjectKey:
          'subscription-plan-images/123e4567-e89b-42d3-a456-426614174000.jpg',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects payment images with a mismatched file signature', async () => {
    const fakeDb = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: () => Promise.resolve([{ code: 'CE' }]),
          }),
        }),
      }),
    };
    const storage = {
      getObjectMetadata: vi.fn().mockResolvedValue({
        contentType: 'image/jpeg',
        contentLength: 20 * 1024 * 1024,
      }),
      getObjectPrefix: vi
        .fn()
        .mockResolvedValue(Uint8Array.from([0x89, 0x50, 0x4e, 0x47])),
    };
    const service = new PaymentsService(
      fakeDb as never,
      storage as never,
      allowAuthorization as never,
    );

    await expect(
      service.createPlan('admin1', 'admin', {
        programId: 'program-1',
        name: 'Review Plan',
        description: 'Access to Civil Engineering review lessons.',
        pricePhp: 1200,
        durationType: 'fixed',
        durationDays: 180,
        imageObjectKey:
          'subscription-plan-images/123e4567-e89b-42d3-a456-426614174000.jpg',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects payment-proof files whose bytes are not an image', async () => {
    const storage = {
      getObjectMetadata: vi.fn().mockResolvedValue({
        contentType: 'image/jpeg',
        contentLength: 100,
      }),
      getObjectPrefix: vi
        .fn()
        .mockResolvedValue(Uint8Array.from([0x00, 0x01, 0x02])),
    };
    const service = new PaymentsService(
      null,
      storage as never,
      allowAuthorization as never,
    );

    await expect(
      service.submitPaymentProof(
        'u1',
        'plan-1',
        'payment-proofs/u1/123e4567-e89b-42d3-a456-426614174000.jpg',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('stores the current Board Exam date for seasonal plans', async () => {
    const insertedPlan: Record<string, unknown> = {};
    const fakeDb = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: () => Promise.resolve([{ code: 'CE' }]),
          }),
        }),
      }),
      insert: () => ({
        values: (values: Record<string, unknown>) => ({
          returning: () => {
            Object.assign(insertedPlan, values);
            return Promise.resolve([
              { id: 'plan-seasonal', ...values, isActive: true },
            ]);
          },
        }),
      }),
    };
    const service = new PaymentsService(
      fakeDb as never,
      {} as never,
      allowAuthorization as never,
    );

    const result = await service.createPlan(
      'admin1',
      'admin',
      {
        programId: 'program-1',
        name: 'Board Exam Season',
        description: 'Access until the scheduled Board Exam.',
        pricePhp: 1500,
        durationType: 'seasonal',
        paymentLink: 'https://pay.example.test/seasonal',
      },
      '2099-11-15',
    );

    expect(insertedPlan).toMatchObject({
      durationType: 'seasonal',
      durationDays: null,
      seasonalBoardExamDate: '2099-11-15',
    });
    expect(result).toMatchObject({
      durationType: 'seasonal',
      durationDays: null,
      seasonalBoardExamDate: '2099-11-15',
    });
  });

  it('updates plan details while preserving its existing QR image', async () => {
    let updatedValues: Record<string, unknown> = {};
    const updatedPlan = {
      id: 'plan-1',
      programId: 'program-1',
      name: 'Updated Plan',
      description: 'Updated description.',
      pricePhp: 900,
      durationType: 'fixed',
      durationDays: 90,
      seasonalBoardExamDate: null,
      qrImageUrl: '/qr-placeholder.svg',
      paymentLink: null,
      isActive: true,
    };
    const fakeDb = {
      select: () => ({
        from: () => ({
          innerJoin: () => ({
            where: () => ({
              limit: () =>
                Promise.resolve([
                  {
                    id: 'plan-1',
                    programId: 'program-1',
                    programCode: 'CE',
                    qrImageUrl: '/qr-placeholder.svg',
                  },
                ]),
            }),
          }),
        }),
      }),
      update: () => ({
        set: (values: Record<string, unknown>) => {
          updatedValues = values;
          return {
            where: () => ({
              returning: () => Promise.resolve([updatedPlan]),
            }),
          };
        },
      }),
    };
    const service = new PaymentsService(
      fakeDb as never,
      {} as never,
      allowAuthorization as never,
    );

    const result = await service.updatePlan(
      'admin1',
      'admin',
      'plan-1',
      {
        programId: 'program-1',
        name: 'Updated Plan',
        description: 'Updated description.',
        pricePhp: 900,
        durationType: 'fixed',
        durationDays: 90,
        paymentMethod: 'image',
      },
      null,
    );

    expect(updatedValues).toMatchObject({
      name: 'Updated Plan',
      durationDays: 90,
      qrImageUrl: '/qr-placeholder.svg',
      paymentLink: null,
    });
    expect(result).toMatchObject({
      id: 'plan-1',
      programCode: 'CE',
      qrImageUrl: '/qr-placeholder.svg',
    });
  });

  it('deactivates plans instead of deleting records with history', async () => {
    let deactivationValues: Record<string, unknown> = {};
    const fakeDb = {
      update: () => ({
        set: (values: Record<string, unknown>) => {
          deactivationValues = values;
          return {
            where: () => ({
              returning: () => Promise.resolve([{ id: 'plan-1' }]),
            }),
          };
        },
      }),
    };
    const service = new PaymentsService(
      fakeDb as never,
      {} as never,
      allowAuthorization as never,
    );

    await service.deactivatePlan('admin1', 'admin', 'plan-1');

    expect(deactivationValues).toEqual({ isActive: false });
  });

  it('cancels all currently active Subscriptions for a user', async () => {
    const returning = vi
      .fn()
      .mockResolvedValue([{ id: 'subscription-1' }, { id: 'subscription-2' }]);
    const where = vi.fn().mockReturnValue({ returning });
    const set = vi.fn().mockReturnValue({ where });
    const update = vi.fn().mockReturnValue({ set });
    const service = new PaymentsService(
      { update } as never,
      {} as never,
      allowAuthorization as never,
    );

    await expect(
      service.revokeActiveSubscriptionsForUser('user-1'),
    ).resolves.toBe(2);
    expect(set).toHaveBeenCalledWith({ status: 'cancelled' });
    expect(where).toHaveBeenCalledOnce();
  });

  it('deletes Payment Proof images connected to the User or their Support Chat', async () => {
    const where = vi
      .fn()
      .mockResolvedValue([
        { objectKey: 'payment-proofs/u1/proof-1.png' },
        { objectKey: 'legacy-proof-2.png' },
      ]);
    const query = {
      from: vi.fn(),
      leftJoin: vi.fn(),
      where,
    };
    query.from.mockReturnValue(query);
    query.leftJoin.mockReturnValue(query);
    const selectDistinct = vi.fn().mockReturnValue(query);
    const deleteObject = vi.fn().mockResolvedValue(undefined);
    const deleteObjectsWithPrefix = vi.fn().mockResolvedValue(undefined);
    const service = new PaymentsService(
      { selectDistinct } as never,
      { deleteObject, deleteObjectsWithPrefix } as never,
      allowAuthorization as never,
    );

    await service.deleteAccountProofImages('u1');

    expect(selectDistinct).toHaveBeenCalledOnce();
    expect(deleteObject).toHaveBeenCalledOnce();
    expect(deleteObject).toHaveBeenCalledWith('legacy-proof-2.png');
    expect(deleteObjectsWithPrefix).toHaveBeenCalledWith('payment-proofs/u1/');
  });

  it('expires seasonal subscriptions at the end of the Board Exam date in Manila', async () => {
    let selectIndex = 0;
    const insertedValues: Record<string, unknown>[] = [];
    const fakeTx = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: () =>
              Promise.resolve(
                selectIndex++ === 0
                  ? [
                      {
                        id: 'proof-seasonal',
                        status: 'pending',
                        planId: 'plan-seasonal',
                        userId: 'user-1',
                        threadId: 'thread-1',
                      },
                    ]
                  : [
                      {
                        id: 'plan-seasonal',
                        name: 'Board Exam Season',
                        programId: 'program-1',
                        durationType: 'seasonal',
                        durationDays: null,
                        seasonalBoardExamDate: '2099-11-15',
                      },
                    ],
              ),
          }),
        }),
      }),
      update: () => ({
        set: () => ({
          where: () => Promise.resolve(),
        }),
      }),
      insert: () => ({
        values: (values: Record<string, unknown>) => {
          insertedValues.push(values);
          return Promise.resolve();
        },
      }),
    };
    const fakeDb = {
      transaction: (callback: (tx: typeof fakeTx) => Promise<unknown>) =>
        callback(fakeTx),
    };
    const service = new PaymentsService(
      fakeDb as never,
      {} as never,
      allowAuthorization as never,
    );

    await service.reviewProof('admin1', 'admin', 'proof-seasonal', 'approve');

    const subscription = insertedValues.find(
      (values) => values.status === 'active',
    );
    expect(subscription?.endsAt).toEqual(
      new Date('2099-11-16T00:00:00.000+08:00'),
    );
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

  it('grants an active fixed plan immediately without recording a payment', async () => {
    const insertedValues: Record<string, unknown>[] = [];
    const fakeTx = {
      select: () => ({
        from: () => ({
          innerJoin: () => ({
            where: () => ({
              limit: async () => [
                {
                  id: 'plan-1',
                  programId: 'program-1',
                  durationType: 'fixed',
                  durationDays: 30,
                  seasonalBoardExamDate: null,
                },
              ],
            }),
          }),
        }),
      }),
      insert: () => ({
        values: (values: Record<string, unknown>) => {
          insertedValues.push(values);
          return Promise.resolve();
        },
      }),
    };
    const fakeDb = {
      transaction: (callback: (tx: typeof fakeTx) => Promise<void>) =>
        callback(fakeTx),
    };
    const service = new PaymentsService(
      fakeDb as never,
      {} as never,
      allowAuthorization as never,
    );
    const before = Date.now();

    await service.grantSubscriptionToUser('user-1', 'plan-1');

    const subscription = insertedValues[0];
    expect(subscription).toMatchObject({
      userId: 'user-1',
      programId: 'program-1',
      planId: 'plan-1',
      status: 'active',
    });
    const startsAt = subscription.startsAt;
    const endsAt = subscription.endsAt;
    expect(startsAt).toBeInstanceOf(Date);
    expect(endsAt).toBeInstanceOf(Date);
    if (!(startsAt instanceof Date) || !(endsAt instanceof Date)) {
      throw new Error('Expected the grant to persist subscription dates');
    }
    expect(endsAt.getTime() - startsAt.getTime()).toBe(
      30 * 24 * 60 * 60 * 1000,
    );
    expect(startsAt.getTime()).toBeGreaterThanOrEqual(before);
  });

  it('rejects manual grants for plans that are not active', async () => {
    const fakeTx = {
      select: () => ({
        from: () => ({
          innerJoin: () => ({
            where: () => ({
              limit: async () => [],
            }),
          }),
        }),
      }),
    };
    const fakeDb = {
      transaction: (callback: (tx: typeof fakeTx) => Promise<unknown>) =>
        callback(fakeTx),
    };
    const service = new PaymentsService(
      fakeDb as never,
      {} as never,
      allowAuthorization as never,
    );

    await expect(
      service.grantSubscriptionToUser('user-1', 'inactive-plan'),
    ).rejects.toBeInstanceOf(NotFoundException);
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
