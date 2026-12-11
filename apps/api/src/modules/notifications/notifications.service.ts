import {
  Injectable,
  Logger,
  OnModuleInit,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  type EmailJobPayload,
  QueuesService,
} from '../../infra/redis/queues.service.js';
import { UsersService } from '../users/users.service.js';

@Injectable()
export class NotificationsService implements OnModuleInit {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly usersService: UsersService,
    @Optional() private readonly queuesService?: QueuesService,
  ) {}

  onModuleInit(): void {
    this.queuesService?.registerEmailHandler((payload) =>
      this.deliverEmail(payload),
    );
  }

  async sendWelcomeEmail(userId: string): Promise<void> {
    const user = await this.usersService.findById(userId);
    if (!user) return;

    await this.dispatchEmail({
      idempotencyKey: `welcome-${user.id}`,
      to: user.email,
      subject: 'Welcome to LisensyadoPH',
      html: `<p>Hi ${escapeHtml(user.fullName)},</p><p>Welcome to LisensyadoPH! Your review workspace is ready.</p>`,
    });
  }

  async sendSubscriptionStatusEmail(input: {
    proofId: string;
    userId: string;
    planName: string;
    decision: 'approve' | 'reject';
    note?: string;
  }): Promise<void> {
    const user = await this.usersService.findById(input.userId);
    if (!user) return;

    const approved = input.decision === 'approve';
    const subject = approved
      ? `LisensyadoPH: ${input.planName} Activated`
      : `LisensyadoPH: Payment Proof Update (${input.planName})`;

    const body = approved
      ? `<p>Hi ${escapeHtml(user.fullName)},</p><p>Your payment for <strong>${escapeHtml(input.planName)}</strong> has been approved and your subscription is now active.</p>`
      : `<p>Hi ${escapeHtml(user.fullName)},</p><p>Your payment proof for <strong>${escapeHtml(input.planName)}</strong> was not approved${input.note ? `: ${escapeHtml(input.note)}` : '. Please upload a clearer receipt in Billing &amp; Chat.'}</p>`;

    await this.dispatchEmail({
      idempotencyKey: `payment-${input.proofId}-${input.decision}`,
      to: user.email,
      subject,
      html: body,
    });
  }

  async sendLoginCode(email: string, challengeId: string, code: string): Promise<void> {
    const clientId = process.env.GMAIL_OAUTH_CLIENT_ID?.trim();
    const clientSecret = process.env.GMAIL_OAUTH_CLIENT_SECRET?.trim();
    const refreshToken = process.env.GMAIL_REFRESH_TOKEN?.trim();
    const senderEmail = process.env.GMAIL_SENDER_EMAIL?.trim();
    if (!clientId || !clientSecret || !refreshToken || !senderEmail) {
      throw new ServiceUnavailableException(
        'Gmail email delivery is not configured',
      );
    }
    if (
      !isEmailAddress(email) ||
      !isEmailAddress(senderEmail) ||
      /[\r\n]/.test(email) ||
      /[\r\n]/.test(senderEmail)
    ) {
      throw new ServiceUnavailableException(
        'Gmail sender or recipient configuration is invalid',
      );
    }

    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
    });
    if (!tokenResponse.ok) {
      throw new ServiceUnavailableException(
        `Gmail authorization failed (${tokenResponse.status})`,
      );
    }
    const tokenData = (await tokenResponse.json()) as {
      access_token?: string;
    };
    if (!tokenData.access_token) {
      throw new ServiceUnavailableException(
        'Gmail authorization returned no access token',
      );
    }

    const message = [
      `From: LisensyadoPH <${senderEmail}>`,
      `To: ${email}`,
      'Subject: Your LisensyadoPH sign-in code',
      `Message-ID: <${challengeId}@auth.lisensyado.ph>`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: 8bit',
      '',
      `Your sign-in code is ${code}. It expires in 10 minutes.`,
      'If you did not request this code, you can ignore this email.',
    ].join('\r\n');
    const raw = Buffer.from(message, 'utf8').toString('base64url');
    const sendResponse = await fetch(
      'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ raw }),
      },
    );
    if (!sendResponse.ok) {
      throw new ServiceUnavailableException(
        `Gmail message delivery failed (${sendResponse.status})`,
      );
    }
  }

  private async dispatchEmail(payload: EmailJobPayload): Promise<void> {
    const queued = await this.queuesService?.enqueueEmail(payload);
    if (!queued) {
      await this.deliverEmail(payload);
    }
  }

  async deliverEmail(payload: EmailJobPayload): Promise<void> {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    if (!apiKey) {
      this.logger.log(
        `Email skipped (RESEND_API_KEY not configured): ${payload.subject} -> ${payload.to}`,
      );
      return;
    }

    const from =
      process.env.EMAIL_FROM?.trim() || 'LisensyadoPH <no-reply@lisensyado.ph>';

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': payload.idempotencyKey,
      },
      body: JSON.stringify({
        from,
        to: [payload.to],
        subject: payload.subject,
        html: payload.html,
      }),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Resend API error (${res.status}): ${text}`);
    }
  }
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function isEmailAddress(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
