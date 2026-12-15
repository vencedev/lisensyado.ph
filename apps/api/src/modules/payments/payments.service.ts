import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { and, asc, desc, eq, gt } from 'drizzle-orm';
import { StorageService } from '../../common/storage.service.js';
import { DRIZZLE_DB } from '../../db/db.module.js';
import type { Database } from '../../db/index.js';
import {
  paymentProofs,
  programs,
  subscriptionPlans,
  subscriptions,
  supportMessages,
  supportThreads,
  users,
} from '../../db/schema.js';
import { AuthorizationService } from '../auth/authorization.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import type {
  AdminPaymentProofDto,
  AdminSupportThreadSummaryDto,
  ProofUploadUrlDto,
  SubscriptionDto,
  SubscriptionPlanDto,
  SupportThreadDto,
} from './payments.dto.js';

const ALLOWED_IMAGE_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

@Injectable()
export class PaymentsService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database | null,
    private readonly storage: StorageService,
    private readonly authorizationService: AuthorizationService,
    @Optional() private readonly notificationsService?: NotificationsService,
  ) {}

  private requireDb(): Database {
    if (!this.db) {
      throw new ServiceUnavailableException('Database is not configured');
    }
    return this.db;
  }

  private async assertCapability(
    userId: string,
    role: string,
    capability:
      | 'payments.view_proofs'
      | 'payments.review_proofs'
      | 'support.view_threads'
      | 'support.reply',
  ): Promise<void> {
    if (
      !(await this.authorizationService.hasAllCapabilities(userId, role, [
        capability,
      ]))
    ) {
      throw new ForbiddenException(`Missing ${capability} capability`);
    }
  }

  private async assertAnyCapability(
    userId: string,
    role: string,
    capabilities:
      | readonly ['payments.view_proofs', 'payments.review_proofs']
      | readonly ['support.view_threads', 'support.reply'],
  ): Promise<void> {
    if (
      !(await this.authorizationService.hasAnyCapability(
        userId,
        role,
        capabilities,
      ))
    ) {
      throw new ForbiddenException(
        `Missing one of the required capabilities: ${capabilities.join(', ')}`,
      );
    }
  }

  async hasActiveEntitlement(
    userId: string,
    programId: string,
  ): Promise<boolean> {
    const [row] = await this.requireDb()
      .select({ id: subscriptions.id })
      .from(subscriptions)
      .where(
        and(
          eq(subscriptions.userId, userId),
          eq(subscriptions.programId, programId),
          eq(subscriptions.status, 'active'),
          gt(subscriptions.endsAt, new Date()),
        ),
      )
      .limit(1);
    return Boolean(row);
  }

  async listPlans(programId?: string): Promise<SubscriptionPlanDto[]> {
    const db = this.requireDb();
    const base = db
      .select({
        id: subscriptionPlans.id,
        programId: subscriptionPlans.programId,
        programCode: programs.code,
        name: subscriptionPlans.name,
        pricePhp: subscriptionPlans.pricePhp,
        durationDays: subscriptionPlans.durationDays,
        qrImageUrl: subscriptionPlans.qrImageUrl,
      })
      .from(subscriptionPlans)
      .innerJoin(programs, eq(subscriptionPlans.programId, programs.id));

    return programId
      ? base.where(
          and(
            eq(subscriptionPlans.isActive, true),
            eq(subscriptionPlans.programId, programId),
          ),
        )
      : base.where(eq(subscriptionPlans.isActive, true));
  }

  async listMySubscriptions(userId: string): Promise<SubscriptionDto[]> {
    const rows = await this.requireDb()
      .select({
        id: subscriptions.id,
        programId: subscriptions.programId,
        programCode: programs.code,
        planName: subscriptionPlans.name,
        status: subscriptions.status,
        startsAt: subscriptions.startsAt,
        endsAt: subscriptions.endsAt,
      })
      .from(subscriptions)
      .innerJoin(programs, eq(subscriptions.programId, programs.id))
      .innerJoin(
        subscriptionPlans,
        eq(subscriptions.planId, subscriptionPlans.id),
      )
      .where(eq(subscriptions.userId, userId))
      .orderBy(desc(subscriptions.createdAt));

    return rows.map((r) => ({
      ...r,
      startsAt: r.startsAt.toISOString(),
      endsAt: r.endsAt.toISOString(),
    }));
  }

  private async ensureThread(userId: string): Promise<string> {
    const db = this.requireDb();
    await db
      .insert(supportThreads)
      .values({ userId })
      .onConflictDoNothing({ target: supportThreads.userId });
    const [thread] = await db
      .select({ id: supportThreads.id })
      .from(supportThreads)
      .where(eq(supportThreads.userId, userId))
      .limit(1);
    return thread.id;
  }

  private async loadThreadMessages(
    threadId: string,
  ): Promise<SupportThreadDto> {
    const rows = await this.requireDb()
      .select({
        id: supportMessages.id,
        senderRole: supportMessages.senderRole,
        body: supportMessages.body,
        createdAt: supportMessages.createdAt,
        proofId: paymentProofs.id,
        proofStatus: paymentProofs.status,
        objectKey: paymentProofs.objectKey,
      })
      .from(supportMessages)
      .leftJoin(paymentProofs, eq(paymentProofs.messageId, supportMessages.id))
      .where(eq(supportMessages.threadId, threadId))
      .orderBy(asc(supportMessages.createdAt));

    const messages = await Promise.all(
      rows.map(async (r) => ({
        id: r.id,
        senderRole: r.senderRole,
        body: r.body,
        createdAt: r.createdAt.toISOString(),
        proofId: r.proofId ?? null,
        proofStatus: r.proofStatus ?? null,
        proofImageUrl: r.objectKey
          ? await this.storage
              .createPresignedDownloadUrl(r.objectKey)
              .catch(() => null)
          : null,
      })),
    );

    return { threadId, messages };
  }

  async getMySupportThread(userId: string): Promise<SupportThreadDto> {
    const threadId = await this.ensureThread(userId);
    return this.loadThreadMessages(threadId);
  }

  async sendSupportMessage(
    userId: string,
    role: string,
    body: string,
  ): Promise<void> {
    const db = this.requireDb();
    const threadId = await this.ensureThread(userId);
    await db.transaction(async (tx) => {
      await tx.insert(supportMessages).values({
        threadId,
        senderUserId: userId,
        senderRole: role === 'reviewee' ? 'reviewee' : 'admin',
        body,
      });
      await tx
        .update(supportThreads)
        .set({ updatedAt: new Date() })
        .where(eq(supportThreads.id, threadId));
    });
  }

  async createProofUploadUrl(
    userId: string,
    contentType: string,
  ): Promise<ProofUploadUrlDto> {
    const ext = ALLOWED_IMAGE_EXT[contentType];
    if (!ext) {
      throw new BadRequestException('Unsupported image content type');
    }
    const objectKey = `payment-proofs/${userId}/${randomUUID()}.${ext}`;
    const uploadUrl = await this.storage.createPresignedUploadUrl(
      objectKey,
      contentType,
    );
    return { uploadUrl, objectKey };
  }

  async submitPaymentProof(
    userId: string,
    planId: string,
    objectKey: string,
    note?: string,
  ): Promise<void> {
    const expectedPrefix = `payment-proofs/${userId}/`;
    if (!objectKey.startsWith(expectedPrefix)) {
      throw new BadRequestException('Invalid payment proof object key');
    }

    const db = this.requireDb();
    const [plan] = await db
      .select({
        id: subscriptionPlans.id,
        name: subscriptionPlans.name,
        pricePhp: subscriptionPlans.pricePhp,
      })
      .from(subscriptionPlans)
      .where(
        and(
          eq(subscriptionPlans.id, planId),
          eq(subscriptionPlans.isActive, true),
        ),
      )
      .limit(1);

    if (!plan) {
      throw new NotFoundException('Subscription plan not found');
    }

    const threadId = await this.ensureThread(userId);
    const messageBody = note?.trim()
      ? `Submitted payment proof for ${plan.name} (PHP ${plan.pricePhp}): ${note.trim()}`
      : `Submitted payment proof for ${plan.name} (PHP ${plan.pricePhp}).`;

    await db.transaction(async (tx) => {
      const [msg] = await tx
        .insert(supportMessages)
        .values({
          threadId,
          senderUserId: userId,
          senderRole: 'reviewee',
          body: messageBody,
        })
        .returning({ id: supportMessages.id });

      await tx.insert(paymentProofs).values({
        threadId,
        messageId: msg.id,
        userId,
        planId: plan.id,
        objectKey,
        status: 'pending',
      });

      await tx
        .update(supportThreads)
        .set({ updatedAt: new Date() })
        .where(eq(supportThreads.id, threadId));
    });
  }

  async listAdminProofs(
    userId: string,
    role: string,
  ): Promise<AdminPaymentProofDto[]> {
    await this.assertAnyCapability(userId, role, [
      'payments.view_proofs',
      'payments.review_proofs',
    ]);

    const rows = await this.requireDb()
      .select({
        id: paymentProofs.id,
        userId: paymentProofs.userId,
        userEmail: users.email,
        userName: users.fullName,
        planName: subscriptionPlans.name,
        pricePhp: subscriptionPlans.pricePhp,
        status: paymentProofs.status,
        objectKey: paymentProofs.objectKey,
        reviewNote: paymentProofs.reviewNote,
        createdAt: paymentProofs.createdAt,
      })
      .from(paymentProofs)
      .innerJoin(users, eq(paymentProofs.userId, users.id))
      .innerJoin(
        subscriptionPlans,
        eq(paymentProofs.planId, subscriptionPlans.id),
      )
      .orderBy(desc(paymentProofs.createdAt))
      .limit(50);

    return Promise.all(
      rows.map(async (r) => ({
        id: r.id,
        userId: r.userId,
        userEmail: r.userEmail,
        userName: r.userName,
        planName: r.planName,
        pricePhp: r.pricePhp,
        status: r.status,
        imageUrl: await this.storage
          .createPresignedDownloadUrl(r.objectKey)
          .catch(() => ''),
        reviewNote: r.reviewNote,
        createdAt: r.createdAt.toISOString(),
      })),
    );
  }

  async reviewProof(
    adminUserId: string,
    adminRole: string,
    proofId: string,
    decision: 'approve' | 'reject',
    note?: string,
  ): Promise<void> {
    await this.assertCapability(
      adminUserId,
      adminRole,
      'payments.review_proofs',
    );

    const db = this.requireDb();
    const outcome = await db.transaction(async (tx) => {
      const [proof] = await tx
        .select()
        .from(paymentProofs)
        .where(eq(paymentProofs.id, proofId))
        .limit(1);

      if (!proof) {
        throw new NotFoundException('Payment proof not found');
      }
      if (proof.status !== 'pending') {
        throw new ConflictException(`Payment proof is already ${proof.status}`);
      }

      const [plan] = await tx
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.id, proof.planId))
        .limit(1);

      if (!plan) {
        throw new NotFoundException('Subscription plan not found');
      }

      const now = new Date();
      const nextStatus = decision === 'approve' ? 'approved' : 'rejected';

      await tx
        .update(paymentProofs)
        .set({
          status: nextStatus,
          reviewedByUserId: adminUserId,
          reviewNote: note ?? null,
          reviewedAt: now,
        })
        .where(
          and(
            eq(paymentProofs.id, proof.id),
            eq(paymentProofs.status, 'pending'),
          ),
        );

      if (decision === 'approve') {
        const endsAt = new Date(
          now.getTime() + plan.durationDays * 24 * 60 * 60 * 1000,
        );
        await tx.insert(subscriptions).values({
          userId: proof.userId,
          programId: plan.programId,
          planId: plan.id,
          status: 'active',
          startsAt: now,
          endsAt,
        });
      }

      const replyBody =
        decision === 'approve'
          ? `Payment approved for ${plan.name}. Your subscription is now active.`
          : `Payment proof rejected${note ? `: ${note}` : '. Please upload a clearer receipt.'}`;

      await tx.insert(supportMessages).values({
        threadId: proof.threadId,
        senderUserId: adminUserId,
        senderRole: 'admin',
        body: replyBody,
      });

      return { userId: proof.userId, planName: plan.name };
    });

    void this.notificationsService
      ?.sendSubscriptionStatusEmail({
        proofId,
        userId: outcome.userId,
        planName: outcome.planName,
        decision,
        note,
      })
      .catch(() => undefined);
  }

  async listAdminThreads(
    userId: string,
    role: string,
  ): Promise<AdminSupportThreadSummaryDto[]> {
    await this.assertAnyCapability(userId, role, [
      'support.view_threads',
      'support.reply',
    ]);
    const rows = await this.requireDb()
      .select({
        threadId: supportThreads.id,
        userId: users.id,
        userName: users.fullName,
        userEmail: users.email,
        updatedAt: supportThreads.updatedAt,
      })
      .from(supportThreads)
      .innerJoin(users, eq(supportThreads.userId, users.id))
      .orderBy(desc(supportThreads.updatedAt))
      .limit(50);

    return rows.map((r) => ({
      ...r,
      updatedAt: r.updatedAt.toISOString(),
    }));
  }

  async getAdminThread(
    userId: string,
    role: string,
    threadId: string,
  ): Promise<SupportThreadDto> {
    await this.assertAnyCapability(userId, role, [
      'support.view_threads',
      'support.reply',
    ]);
    return this.loadThreadMessages(threadId);
  }

  async replyToThread(
    adminUserId: string,
    role: string,
    threadId: string,
    body: string,
  ): Promise<void> {
    await this.assertCapability(adminUserId, role, 'support.reply');
    const db = this.requireDb();
    await db.transaction(async (tx) => {
      await tx.insert(supportMessages).values({
        threadId,
        senderUserId: adminUserId,
        senderRole: 'admin',
        body,
      });
      await tx
        .update(supportThreads)
        .set({ updatedAt: new Date() })
        .where(eq(supportThreads.id, threadId));
    });
  }

  async getAdminPaymentStats(): Promise<{
    totalRevenuePhp: number;
    activeSubscriptions: number;
    approvedCount: number;
    approvedPhp: number;
    pendingCount: number;
    pendingPhp: number;
    rejectedCount: number;
    rejectedPhp: number;
    byProgram: Record<
      string,
      { revenuePhp: number; activeSubscriptions: number }
    >;
    monthlyRevenue: Record<
      string,
      {
        revenuePhp: number;
        subscriptionsCount: number;
        approvedProofsCount: number;
      }
    >;
  }> {
    const db = this.requireDb();
    const now = new Date();
    const [subRows, proofRows] = await Promise.all([
      db
        .select({
          programId: subscriptions.programId,
          status: subscriptions.status,
          endsAt: subscriptions.endsAt,
          createdAt: subscriptions.createdAt,
          pricePhp: subscriptionPlans.pricePhp,
        })
        .from(subscriptions)
        .innerJoin(
          subscriptionPlans,
          eq(subscriptions.planId, subscriptionPlans.id),
        ),
      db
        .select({
          status: paymentProofs.status,
          createdAt: paymentProofs.createdAt,
          reviewedAt: paymentProofs.reviewedAt,
          pricePhp: subscriptionPlans.pricePhp,
        })
        .from(paymentProofs)
        .innerJoin(
          subscriptionPlans,
          eq(paymentProofs.planId, subscriptionPlans.id),
        ),
    ]);

    let totalRevenuePhp = 0;
    let activeSubscriptions = 0;
    const byProgram: Record<
      string,
      { revenuePhp: number; activeSubscriptions: number }
    > = {};
    const monthlyRevenue: Record<
      string,
      {
        revenuePhp: number;
        subscriptionsCount: number;
        approvedProofsCount: number;
      }
    > = {};

    const ensureMonth = (monthKey: string) => {
      if (!monthlyRevenue[monthKey]) {
        monthlyRevenue[monthKey] = {
          revenuePhp: 0,
          subscriptionsCount: 0,
          approvedProofsCount: 0,
        };
      }
      return monthlyRevenue[monthKey];
    };

    for (const row of subRows) {
      totalRevenuePhp += row.pricePhp;
      const isActive = row.status === 'active' && row.endsAt > now;
      if (isActive) activeSubscriptions += 1;

      if (!byProgram[row.programId]) {
        byProgram[row.programId] = { revenuePhp: 0, activeSubscriptions: 0 };
      }
      byProgram[row.programId].revenuePhp += row.pricePhp;
      if (isActive) byProgram[row.programId].activeSubscriptions += 1;

      const monthKey = row.createdAt
        .toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
        .slice(0, 7);
      const m = ensureMonth(monthKey);
      m.revenuePhp += row.pricePhp;
      m.subscriptionsCount += 1;
    }

    let approvedCount = 0;
    let approvedPhp = 0;
    let pendingCount = 0;
    let pendingPhp = 0;
    let rejectedCount = 0;
    let rejectedPhp = 0;

    for (const row of proofRows) {
      if (row.status === 'approved') {
        approvedCount += 1;
        approvedPhp += row.pricePhp;
        const refDate = row.reviewedAt ?? row.createdAt;
        const monthKey = refDate
          .toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
          .slice(0, 7);
        ensureMonth(monthKey).approvedProofsCount += 1;
      } else if (row.status === 'pending') {
        pendingCount += 1;
        pendingPhp += row.pricePhp;
      } else if (row.status === 'rejected') {
        rejectedCount += 1;
        rejectedPhp += row.pricePhp;
      }
    }

    return {
      totalRevenuePhp,
      activeSubscriptions,
      approvedCount,
      approvedPhp,
      pendingCount,
      pendingPhp,
      rejectedCount,
      rejectedPhp,
      byProgram,
      monthlyRevenue,
    };
  }

  async getAdminSupportStats(): Promise<{
    totalThreads: number;
    awaitingReplyCount: number;
    messagesLast7Days: number;
  }> {
    const db = this.requireDb();
    const since7d = new Date(Date.now() - 7 * 86_400_000);
    const [threads, messages] = await Promise.all([
      db.select({ id: supportThreads.id }).from(supportThreads),
      db
        .select({
          threadId: supportMessages.threadId,
          senderRole: supportMessages.senderRole,
          createdAt: supportMessages.createdAt,
        })
        .from(supportMessages)
        .orderBy(desc(supportMessages.createdAt)),
    ]);

    const latestByThread = new Map<string, string>();
    let messagesLast7Days = 0;

    for (const msg of messages) {
      if (!latestByThread.has(msg.threadId)) {
        latestByThread.set(msg.threadId, msg.senderRole);
      }
      if (msg.createdAt >= since7d) {
        messagesLast7Days += 1;
      }
    }

    let awaitingReplyCount = 0;
    for (const role of latestByThread.values()) {
      if (role === 'reviewee') awaitingReplyCount += 1;
    }

    return {
      totalThreads: threads.length,
      awaitingReplyCount,
      messagesLast7Days,
    };
  }
}
