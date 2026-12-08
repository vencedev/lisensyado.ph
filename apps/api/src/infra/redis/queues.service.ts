import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import { RedisService } from './redis.service.js';

export const EXAM_EXPIRY_QUEUE = 'exam-expiry';
export const EMAIL_NOTIFICATIONS_QUEUE = 'email-notifications';

export interface EmailJobPayload {
  idempotencyKey: string;
  to: string;
  subject: string;
  html: string;
}

@Injectable()
export class QueuesService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(QueuesService.name);
  private examExpiryQueue: Queue<{ attemptId: string }> | null = null;
  private examExpiryWorker: Worker<{ attemptId: string }> | null = null;
  private examExpiryHandler: ((attemptId: string) => Promise<void>) | null = null;
  private emailQueue: Queue<EmailJobPayload> | null = null;
  private emailWorker: Worker<EmailJobPayload> | null = null;
  private emailHandler: ((payload: EmailJobPayload) => Promise<void>) | null = null;

  constructor(private readonly redisService: RedisService) {}

  registerExamExpiryHandler(
    handler: (attemptId: string) => Promise<void>,
  ): void {
    this.examExpiryHandler = handler;
  }

  registerEmailHandler(
    handler: (payload: EmailJobPayload) => Promise<void>,
  ): void {
    this.emailHandler = handler;
  }

  onModuleInit(): void {
    const connection = this.redisService.getBullConnectionOptions();
    if (!connection) return;

    this.examExpiryQueue = new Queue<{ attemptId: string }>(EXAM_EXPIRY_QUEUE, {
      connection,
    });
    this.examExpiryQueue.on('error', (err) => {
      this.logger.warn(`Exam expiry queue error: ${err.message}`);
    });

    this.examExpiryWorker = new Worker<{ attemptId: string }>(
      EXAM_EXPIRY_QUEUE,
      async (job) => {
        if (this.examExpiryHandler) {
          await this.examExpiryHandler(job.data.attemptId);
        }
      },
      { connection },
    );
    this.examExpiryWorker.on('error', (err) => {
      this.logger.warn(`Exam expiry worker error: ${err.message}`);
    });

    this.emailQueue = new Queue<EmailJobPayload>(EMAIL_NOTIFICATIONS_QUEUE, {
      connection,
    });
    this.emailQueue.on('error', (err) => {
      this.logger.warn(`Email queue error: ${err.message}`);
    });

    this.emailWorker = new Worker<EmailJobPayload>(
      EMAIL_NOTIFICATIONS_QUEUE,
      async (job) => {
        if (this.emailHandler) {
          await this.emailHandler(job.data);
        }
      },
      { connection },
    );
    this.emailWorker.on('error', (err) => {
      this.logger.warn(`Email worker error: ${err.message}`);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.examExpiryWorker?.close().catch(() => undefined);
    await this.examExpiryQueue?.close().catch(() => undefined);
    await this.emailWorker?.close().catch(() => undefined);
    await this.emailQueue?.close().catch(() => undefined);
    this.examExpiryWorker = null;
    this.examExpiryQueue = null;
    this.emailWorker = null;
    this.emailQueue = null;
  }

  async enqueueEmail(payload: EmailJobPayload): Promise<boolean> {
    if (!this.emailQueue) return false;
    try {
      await this.emailQueue.add('send-email', payload, {
        jobId: payload.idempotencyKey,
        attempts: 3,
        backoff: { type: 'exponential', delay: 5_000 },
        removeOnComplete: true,
        removeOnFail: 100,
      });
      return true;
    } catch (err) {
      this.logger.warn(
        `Failed to enqueue email ${payload.idempotencyKey}: ${(err as Error).message}`,
      );
      return false;
    }
  }

  async scheduleExamExpiry(attemptId: string, delayMs: number): Promise<void> {
    if (!this.examExpiryQueue) return;
    try {
      await this.examExpiryQueue.add(
        'expire-attempt',
        { attemptId },
        {
          jobId: `expire-${attemptId}`,
          delay: Math.max(0, delayMs),
          removeOnComplete: true,
          removeOnFail: 100,
        },
      );
    } catch (err) {
      this.logger.warn(
        `Failed to enqueue exam expiry for ${attemptId}: ${(err as Error).message}`,
      );
    }
  }

  async cancelExamExpiry(attemptId: string): Promise<void> {
    if (!this.examExpiryQueue) return;
    try {
      const job = await this.examExpiryQueue.getJob(`expire-${attemptId}`);
      if (job) {
        await job.remove();
      }
    } catch {
      // Best-effort cancellation; submitAttempt is idempotent.
    }
  }
}
