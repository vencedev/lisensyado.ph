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
import { and, asc, desc, eq, gt, or } from 'drizzle-orm';
import { StorageService } from '../../common/storage.service.js';
import {
  IMAGE_UPLOAD_EXTENSIONS,
  MAX_IMAGE_UPLOAD_BYTES,
  matchesImageSignature,
} from '../../common/image-upload.js';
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
  CreateSubscriptionPlanDto,
  PlanImageUploadRequestDto,
  PlanImageUploadUrlDto,
  ProofUploadUrlDto,
  SubscriptionDto,
  SubscriptionPlanDto,
  SupportThreadDto,
  UpdateSubscriptionPlanDto,
} from './payments.dto.js';

const ALLOWED_IMAGE_EXT: Record<string, string> = IMAGE_UPLOAD_EXTENSIONS;
const DAY_MS = 24 * 60 * 60 * 1000;

function getSeasonalPlanEnd(boardExamDate: string): Date {
  const examDate = new Date(`${boardExamDate}T00:00:00.000Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(boardExamDate) ||
    Number.isNaN(examDate.getTime()) ||
    examDate.toISOString().slice(0, 10) !== boardExamDate
  ) {
    throw new BadRequestException('Invalid Board Exam date for seasonal plan');
  }
  const dayAfterExam = new Date(examDate.getTime() + DAY_MS)
    .toISOString()
    .slice(0, 10);
  return new Date(`${dayAfterExam}T00:00:00.000+08:00`);
}

function getSubscriptionEnd(
  plan: {
    durationType: 'fixed' | 'seasonal';
    durationDays: number | null;
    seasonalBoardExamDate: string | null;
  },
  startsAt: Date,
): Date {
  const endsAt =
    plan.durationType === 'seasonal'
      ? plan.seasonalBoardExamDate
        ? getSeasonalPlanEnd(plan.seasonalBoardExamDate)
        : null
      : plan.durationDays === null
        ? null
        : new Date(startsAt.getTime() + plan.durationDays * DAY_MS);

  if (!endsAt || endsAt <= startsAt) {
    throw new ConflictException(
      'Subscription plan duration is no longer valid',
    );
  }
  return endsAt;
}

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
      | 'payments.manage_plans'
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

  async revokeActiveSubscriptionsForUser(userId: string): Promise<number> {
    const revoked = await this.requireDb()
      .update(subscriptions)
      .set({ status: 'cancelled' })
      .where(
        and(
          eq(subscriptions.userId, userId),
          eq(subscriptions.status, 'active'),
          gt(subscriptions.endsAt, new Date()),
        ),
      )
      .returning({ id: subscriptions.id });
    return revoked.length;
  }

  async deleteAccountProofImages(userId: string): Promise<void> {
    const proofPrefix = `payment-proofs/${userId}/`;
    const proofs = await this.requireDb()
      .selectDistinct({ objectKey: paymentProofs.objectKey })
      .from(paymentProofs)
      .leftJoin(
        supportMessages,
        eq(paymentProofs.messageId, supportMessages.id),
      )
      .leftJoin(supportThreads, eq(paymentProofs.threadId, supportThreads.id))
      .where(
        or(
          eq(paymentProofs.userId, userId),
          eq(supportMessages.senderUserId, userId),
          eq(supportThreads.userId, userId),
        ),
      );

    for (const proof of proofs) {
      if (!proof.objectKey.startsWith(proofPrefix)) {
        await this.storage.deleteObject(proof.objectKey);
      }
    }
    await this.storage.deleteObjectsWithPrefix(proofPrefix);
  }

  async listPlans(programId?: string): Promise<SubscriptionPlanDto[]> {
    const db = this.requireDb();
    const base = db
      .select({
        id: subscriptionPlans.id,
        programId: subscriptionPlans.programId,
        programCode: programs.code,
        name: subscriptionPlans.name,
        description: subscriptionPlans.description,
        pricePhp: subscriptionPlans.pricePhp,
        durationType: subscriptionPlans.durationType,
        durationDays: subscriptionPlans.durationDays,
        seasonalBoardExamDate: subscriptionPlans.seasonalBoardExamDate,
        qrImageUrl: subscriptionPlans.qrImageUrl,
        paymentLink: subscriptionPlans.paymentLink,
      })
      .from(subscriptionPlans)
      .innerJoin(programs, eq(subscriptionPlans.programId, programs.id));

    const rows = await (programId
      ? base.where(
          and(
            eq(subscriptionPlans.isActive, true),
            eq(subscriptionPlans.programId, programId),
          ),
        )
      : base.where(eq(subscriptionPlans.isActive, true)));
    const now = new Date();
    return Promise.all(
      rows
        .filter(
          (plan) =>
            plan.durationType === 'fixed' ||
            (plan.seasonalBoardExamDate &&
              getSeasonalPlanEnd(plan.seasonalBoardExamDate) > now),
        )
        .map((plan) => this.presentPlan(plan)),
    );
  }

  private async presentPlan<T extends { qrImageUrl: string | null }>(
    plan: T,
  ): Promise<
    Omit<T, 'qrImageUrl'> & {
      qrImageUrl: string | null;
      qrImageDownloadUrl: string | null;
    }
  > {
    if (!plan.qrImageUrl?.startsWith('subscription-plan-images/')) {
      return { ...plan, qrImageDownloadUrl: null };
    }
    const [qrImageUrl, qrImageDownloadUrl] = await Promise.all([
      this.storage.createPresignedDownloadUrl(plan.qrImageUrl, 3600, 'inline'),
      this.storage.createPresignedDownloadUrl(
        plan.qrImageUrl,
        3600,
        'attachment',
      ),
    ]);
    return {
      ...plan,
      qrImageUrl,
      qrImageDownloadUrl,
    };
  }

  async createPlanImageUploadUrl(
    adminUserId: string,
    role: string,
    dto: PlanImageUploadRequestDto,
  ): Promise<PlanImageUploadUrlDto> {
    await this.assertCapability(adminUserId, role, 'payments.manage_plans');
    const ext = ALLOWED_IMAGE_EXT[dto.contentType];
    if (
      !ext ||
      !Number.isSafeInteger(dto.contentLength) ||
      dto.contentLength < 1
    ) {
      throw new BadRequestException('Unsupported or invalid plan image');
    }

    const objectKey = `subscription-plan-images/${randomUUID()}.${ext}`;
    const uploadUrl = await this.storage.createPresignedUploadUrl(
      objectKey,
      dto.contentType,
      300,
      dto.contentLength,
    );
    return { uploadUrl, objectKey };
  }

  async createPlan(
    adminUserId: string,
    role: string,
    dto: CreateSubscriptionPlanDto,
    seasonalBoardExamDate: string | null = null,
  ): Promise<SubscriptionPlanDto> {
    await this.assertCapability(adminUserId, role, 'payments.manage_plans');
    const name = dto.name.trim();
    const description = dto.description.trim();
    const paymentLink = dto.paymentLink?.trim() || null;
    const imageObjectKey = dto.imageObjectKey?.trim() || null;
    const isFixedDuration = dto.durationType === 'fixed';
    const durationDays = isFixedDuration ? (dto.durationDays ?? null) : null;
    if (
      name.length < 2 ||
      name.length > 80 ||
      !description ||
      description.length > 500 ||
      !Number.isInteger(dto.pricePhp) ||
      dto.pricePhp < 0 ||
      !['fixed', 'seasonal'].includes(dto.durationType) ||
      (isFixedDuration &&
        (durationDays === null ||
          !Number.isInteger(durationDays) ||
          durationDays < 1)) ||
      (!isFixedDuration && dto.durationDays !== undefined)
    ) {
      throw new BadRequestException('Invalid subscription plan details');
    }
    if (
      !isFixedDuration &&
      (!seasonalBoardExamDate ||
        getSeasonalPlanEnd(seasonalBoardExamDate) <= new Date())
    ) {
      throw new BadRequestException(
        'A future Board Exam date is required for a seasonal plan',
      );
    }
    if (Boolean(paymentLink) === Boolean(imageObjectKey)) {
      throw new BadRequestException(
        'Provide exactly one payment link or payment image',
      );
    }

    if (paymentLink) {
      let parsedLink: URL;
      try {
        parsedLink = new URL(paymentLink);
      } catch {
        throw new BadRequestException('Payment link must be a valid HTTPS URL');
      }
      if (parsedLink.protocol !== 'https:') {
        throw new BadRequestException('Payment link must use HTTPS');
      }
    }

    const db = this.requireDb();
    const [program] = await db
      .select({ code: programs.code })
      .from(programs)
      .where(eq(programs.id, dto.programId))
      .limit(1);
    if (!program) throw new NotFoundException('Program not found');

    let qrImageUrl: string | null = null;
    if (imageObjectKey) {
      await this.assertValidPlanImage(imageObjectKey);
      qrImageUrl = imageObjectKey;
    }

    const [created] = await db
      .insert(subscriptionPlans)
      .values({
        programId: dto.programId,
        name,
        description,
        pricePhp: dto.pricePhp,
        durationType: dto.durationType,
        durationDays,
        seasonalBoardExamDate: isFixedDuration ? null : seasonalBoardExamDate,
        qrImageUrl,
        paymentLink,
      })
      .returning();
    if (!created) {
      throw new ServiceUnavailableException(
        'Unable to create subscription plan',
      );
    }

    return this.presentPlan({ ...created, programCode: program.code });
  }

  async updatePlan(
    adminUserId: string,
    role: string,
    planId: string,
    dto: UpdateSubscriptionPlanDto,
    seasonalBoardExamDate: string | null,
  ): Promise<SubscriptionPlanDto> {
    await this.assertCapability(adminUserId, role, 'payments.manage_plans');
    const name = dto.name.trim();
    const description = dto.description.trim();
    const durationDays =
      dto.durationType === 'fixed' ? (dto.durationDays ?? null) : null;
    if (
      name.length < 2 ||
      name.length > 80 ||
      !description ||
      description.length > 500 ||
      !Number.isInteger(dto.pricePhp) ||
      dto.pricePhp < 0 ||
      !['fixed', 'seasonal'].includes(dto.durationType) ||
      (dto.durationType === 'fixed' &&
        (durationDays === null ||
          !Number.isInteger(durationDays) ||
          durationDays < 1)) ||
      !['link', 'image'].includes(dto.paymentMethod) ||
      (dto.durationType === 'seasonal' && dto.durationDays !== undefined)
    ) {
      throw new BadRequestException('Invalid subscription plan details');
    }
    if (
      dto.durationType === 'seasonal' &&
      (!seasonalBoardExamDate ||
        getSeasonalPlanEnd(seasonalBoardExamDate) <= new Date())
    ) {
      throw new BadRequestException(
        'A future Board Exam date is required for a seasonal plan',
      );
    }

    const db = this.requireDb();
    const [existing] = await db
      .select({
        id: subscriptionPlans.id,
        programId: subscriptionPlans.programId,
        programCode: programs.code,
        qrImageUrl: subscriptionPlans.qrImageUrl,
      })
      .from(subscriptionPlans)
      .innerJoin(programs, eq(subscriptionPlans.programId, programs.id))
      .where(
        and(
          eq(subscriptionPlans.id, planId),
          eq(subscriptionPlans.isActive, true),
        ),
      )
      .limit(1);
    if (!existing) throw new NotFoundException('Subscription plan not found');
    if (existing.programId !== dto.programId) {
      throw new BadRequestException(
        'A subscription plan cannot be moved to another Program',
      );
    }

    let paymentLink: string | null = null;
    let qrImageUrl: string | null = null;
    if (dto.paymentMethod === 'link') {
      paymentLink = dto.paymentLink?.trim() || null;
      if (!paymentLink || dto.imageObjectKey !== undefined) {
        throw new BadRequestException(
          'Provide exactly one payment link or payment image',
        );
      }
      let parsedLink: URL;
      try {
        parsedLink = new URL(paymentLink);
      } catch {
        throw new BadRequestException('Payment link must be a valid HTTPS URL');
      }
      if (parsedLink.protocol !== 'https:') {
        throw new BadRequestException('Payment link must use HTTPS');
      }
    } else {
      if (dto.paymentLink !== undefined) {
        throw new BadRequestException(
          'Provide exactly one payment link or payment image',
        );
      }
      qrImageUrl = dto.imageObjectKey?.trim() || existing.qrImageUrl;
      if (!qrImageUrl) {
        throw new BadRequestException('Choose a payment image');
      }
      if (dto.imageObjectKey) {
        await this.assertValidPlanImage(dto.imageObjectKey.trim());
      }
    }

    const [updated] = await db
      .update(subscriptionPlans)
      .set({
        name,
        description,
        pricePhp: dto.pricePhp,
        durationType: dto.durationType,
        durationDays,
        seasonalBoardExamDate:
          dto.durationType === 'seasonal' ? seasonalBoardExamDate : null,
        qrImageUrl,
        paymentLink,
      })
      .where(
        and(
          eq(subscriptionPlans.id, planId),
          eq(subscriptionPlans.isActive, true),
        ),
      )
      .returning();
    if (!updated) throw new NotFoundException('Subscription plan not found');

    return this.presentPlan({ ...updated, programCode: existing.programCode });
  }

  async deactivatePlan(
    adminUserId: string,
    role: string,
    planId: string,
  ): Promise<void> {
    await this.assertCapability(adminUserId, role, 'payments.manage_plans');
    const [deactivated] = await this.requireDb()
      .update(subscriptionPlans)
      .set({ isActive: false })
      .where(
        and(
          eq(subscriptionPlans.id, planId),
          eq(subscriptionPlans.isActive, true),
        ),
      )
      .returning({ id: subscriptionPlans.id });
    if (!deactivated)
      throw new NotFoundException('Subscription plan not found');
  }

  private async assertValidPlanImage(imageObjectKey: string): Promise<void> {
    const match =
      /^subscription-plan-images\/([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.(png|jpg|webp)$/i.exec(
        imageObjectKey,
      );
    if (!match) {
      throw new BadRequestException('Invalid payment image object key');
    }
    let metadata: Awaited<ReturnType<StorageService['getObjectMetadata']>>;
    try {
      metadata = await this.storage.getObjectMetadata(imageObjectKey);
    } catch (error) {
      const errorName =
        typeof error === 'object' && error !== null && 'name' in error
          ? error.name
          : undefined;
      const statusCode =
        typeof error === 'object' &&
        error !== null &&
        '$metadata' in error &&
        typeof error.$metadata === 'object' &&
        error.$metadata !== null &&
        'httpStatusCode' in error.$metadata
          ? error.$metadata.httpStatusCode
          : undefined;
      if (
        errorName === 'NotFound' ||
        errorName === 'NoSuchKey' ||
        statusCode === 404
      ) {
        throw new BadRequestException(
          'Uploaded payment image was not found. Please upload it again.',
        );
      }
      throw new ServiceUnavailableException(
        'Unable to verify the uploaded payment image in object storage',
      );
    }
    const contentTypeByExtension: Record<string, string> = {
      png: 'image/png',
      jpg: 'image/jpeg',
      webp: 'image/webp',
    };
    if (
      metadata.contentType !== contentTypeByExtension[match[2].toLowerCase()] ||
      !metadata.contentLength
    ) {
      throw new BadRequestException('Payment image is invalid');
    }
    if (
      !matchesImageSignature(
        metadata.contentType,
        await this.storage.getObjectPrefix(imageObjectKey),
      )
    ) {
      throw new BadRequestException('Uploaded payment image is invalid');
    }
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

  async grantSubscriptionToUser(
    userId: string,
    planId: string,
  ): Promise<void> {
    const db = this.requireDb();
    await db.transaction(async (tx) => {
      const [plan] = await tx
        .select({
          id: subscriptionPlans.id,
          programId: subscriptionPlans.programId,
          durationType: subscriptionPlans.durationType,
          durationDays: subscriptionPlans.durationDays,
          seasonalBoardExamDate: subscriptionPlans.seasonalBoardExamDate,
        })
        .from(subscriptionPlans)
        .innerJoin(programs, eq(subscriptionPlans.programId, programs.id))
        .where(
          and(
            eq(subscriptionPlans.id, planId),
            eq(subscriptionPlans.isActive, true),
          ),
        )
        .limit(1);

      if (!plan) {
        throw new NotFoundException('Active subscription plan not found');
      }

      const startsAt = new Date();
      const endsAt = getSubscriptionEnd(plan, startsAt);

      await tx.insert(subscriptions).values({
        userId,
        programId: plan.programId,
        planId: plan.id,
        status: 'active',
        startsAt,
        endsAt,
      });
    });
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
    contentLength: number,
  ): Promise<ProofUploadUrlDto> {
    const ext = ALLOWED_IMAGE_EXT[contentType];
    if (!ext) {
      throw new BadRequestException('Unsupported image content type');
    }
    if (
      !Number.isSafeInteger(contentLength) ||
      contentLength < 1 ||
      contentLength > MAX_IMAGE_UPLOAD_BYTES
    ) {
      throw new BadRequestException('Payment proof must be 5 MB or smaller');
    }
    const objectKey = `payment-proofs/${userId}/${randomUUID()}.${ext}`;
    const uploadUrl = await this.storage.createPresignedUploadUrl(
      objectKey,
      contentType,
      300,
      contentLength,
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
    const objectName = objectKey.startsWith(expectedPrefix)
      ? objectKey.slice(expectedPrefix.length)
      : '';
    const objectMatch =
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$/i.exec(
        objectName,
      );
    if (!objectMatch) {
      throw new BadRequestException('Invalid payment proof object key');
    }
    const metadata = await this.storage.getObjectMetadata(objectKey);
    if (
      !metadata.contentLength ||
      metadata.contentLength > MAX_IMAGE_UPLOAD_BYTES ||
      !metadata.contentType ||
      ALLOWED_IMAGE_EXT[metadata.contentType] !== objectMatch[1].toLowerCase()
    ) {
      throw new BadRequestException('Invalid payment proof image');
    }
    if (
      !matchesImageSignature(
        metadata.contentType,
        await this.storage.getObjectPrefix(objectKey),
      )
    ) {
      throw new BadRequestException(
        'Uploaded payment proof is not a valid image',
      );
    }

    const db = this.requireDb();
    const [plan] = await db
      .select({
        id: subscriptionPlans.id,
        name: subscriptionPlans.name,
        pricePhp: subscriptionPlans.pricePhp,
        durationType: subscriptionPlans.durationType,
        seasonalBoardExamDate: subscriptionPlans.seasonalBoardExamDate,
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
    if (
      plan.durationType === 'seasonal' &&
      (!plan.seasonalBoardExamDate ||
        getSeasonalPlanEnd(plan.seasonalBoardExamDate) <= new Date())
    ) {
      throw new ConflictException(
        'This seasonal subscription plan has expired',
      );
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
        const endsAt = getSubscriptionEnd(plan, now);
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
