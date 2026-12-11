import { afterEach, describe, expect, it, vi } from 'vitest';
import type { QueuesService } from '../../infra/redis/queues.service.js';
import type { UsersService } from '../users/users.service.js';
import { NotificationsService } from './notifications.service.js';

describe('NotificationsService', () => {
  const originalEnv = {
    resendApiKey: process.env.RESEND_API_KEY,
    gmailClientId: process.env.GMAIL_OAUTH_CLIENT_ID,
    gmailClientSecret: process.env.GMAIL_OAUTH_CLIENT_SECRET,
    gmailRefreshToken: process.env.GMAIL_REFRESH_TOKEN,
    gmailSenderEmail: process.env.GMAIL_SENDER_EMAIL,
  };

  afterEach(() => {
    restoreEnv('RESEND_API_KEY', originalEnv.resendApiKey);
    restoreEnv('GMAIL_OAUTH_CLIENT_ID', originalEnv.gmailClientId);
    restoreEnv('GMAIL_OAUTH_CLIENT_SECRET', originalEnv.gmailClientSecret);
    restoreEnv('GMAIL_REFRESH_TOKEN', originalEnv.gmailRefreshToken);
    restoreEnv('GMAIL_SENDER_EMAIL', originalEnv.gmailSenderEmail);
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
      (init?.headers as Record<string, string> | undefined)?.[
        'Idempotency-Key'
      ],
    ).toBe('payment-proof-1-approve');
  });

  it('sends login codes through the connected Gmail API mailbox', async () => {
    process.env.GMAIL_OAUTH_CLIENT_ID = 'gmail-client-id';
    process.env.GMAIL_OAUTH_CLIENT_SECRET = 'gmail-client-secret';
    process.env.GMAIL_REFRESH_TOKEN = 'gmail-refresh-token';
    process.env.GMAIL_SENDER_EMAIL = 'noreply@example.com';
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'access-token' }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(new Response('{}', { status: 200 }));
    const service = new NotificationsService({} as UsersService);

    await service.sendLoginCode('juan@example.com', 'challenge-1', '123456');

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(fetchSpy.mock.calls[0][0]).toBe(
      'https://oauth2.googleapis.com/token',
    );
    const [url, init] = fetchSpy.mock.calls[1];
    expect(url).toBe(
      'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    );
    expect(
      (init?.headers as Record<string, string> | undefined)?.Authorization,
    ).toBe('Bearer access-token');
    const body = init?.body;
    if (typeof body !== 'string') {
      throw new Error('Expected the Gmail request to contain a JSON body');
    }
    const payload = JSON.parse(body) as { raw: string };
    const message = Buffer.from(payload.raw, 'base64url').toString('utf8');
    expect(message).toContain('To: juan@example.com');
    expect(message).toContain('From: LisensyadoPH <noreply@example.com>');
    expect(message).toContain('123456');
  });

  it('fails login-code delivery explicitly when Gmail is not configured', async () => {
    delete process.env.GMAIL_OAUTH_CLIENT_ID;
    delete process.env.GMAIL_OAUTH_CLIENT_SECRET;
    delete process.env.GMAIL_REFRESH_TOKEN;
    delete process.env.GMAIL_SENDER_EMAIL;
    const service = new NotificationsService({} as UsersService);

    await expect(
      service.sendLoginCode('juan@example.com', 'challenge-1', '123456'),
    ).rejects.toThrow('Gmail email delivery is not configured');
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

function restoreEnv(name: string, value: string | undefined): void {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
