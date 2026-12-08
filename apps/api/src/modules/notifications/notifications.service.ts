import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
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
