import { afterEach, describe, expect, it, vi } from 'vitest';
import type { QueuesService } from '../../infra/redis/queues.service.js';
import type { UsersService } from '../users/users.service.js';
import { NotificationsService } from './notifications.service.js';

describe('NotificationsService', () => {
  const originalKey = process.env.RESEND_API_KEY;

  afterEach(() => {
    process.env.RESEND_API_KEY = originalKey;
    vi.restoreAllMocks();
  });

  it('skips delivery cleanly when RESEND_API_KEY is unset', async () => {
    delete process.env.RESEND_API_KEY;
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const usersService = {
      findById: vi.fn().mockResolvedValue({
        id: 'u1',
        email: 'juan@example.com',
        fullName: 'Juan Dela Cruz',
        role: 'reviewee',
        targetExamDate: null,
      }),
    } as unknown as UsersService;

    const service = new NotificationsService(usersService);
    await expect(service.sendWelcomeEmail('u1')).resolves.toBeUndefined();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('calls Resend API with Idempotency-Key when RESEND_API_KEY is configured', async () => {
    process.env.RESEND_API_KEY = 're_test_123';
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('{}', { status: 200 }));

    const usersService = {
      findById: vi.fn().mockResolvedValue({
        id: 'u1',
        email: 'juan@example.com',
        fullName: 'Juan <Admin>',
        role: 'reviewee',
        targetExamDate: null,
      }),
    } as unknown as UsersService;

    const service = new NotificationsService(usersService);
    await service.sendSubscriptionStatusEmail({
      proofId: 'proof-1',
      userId: 'u1',
      planName: 'CE Pro 90d',
      decision: 'approve',
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    expect(
      (init?.headers as Record<string, string> | undefined)?.['Idempotency-Key'],
    ).toBe('payment-proof-1-approve');
  });

  it('enqueues email to BullMQ when queue is available', async () => {
    const enqueueEmail = vi.fn().mockResolvedValue(true);
    const queuesService = { enqueueEmail } as unknown as QueuesService;
    const usersService = {
      findById: vi.fn().mockResolvedValue({
        id: 'u2',
        email: 'maria@example.com',
        fullName: 'Maria Santos',
        role: 'reviewee',
        targetExamDate: null,
      }),
    } as unknown as UsersService;

    const service = new NotificationsService(usersService, queuesService);
    await service.sendWelcomeEmail('u2');
    expect(enqueueEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: 'welcome-u2',
        to: 'maria@example.com',
      }),
    );
  });
});
