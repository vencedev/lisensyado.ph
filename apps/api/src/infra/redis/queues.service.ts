import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import { RedisService } from './redis.service.js';

export const EXAM_EXPIRY_QUEUE = 'exam-expiry';
export const EMAIL_NOTIFICATIONS_QUEUE = 'email-notifications';
export const STUDY_TIME_EXPIRY_QUEUE = 'study-time-expiry';
export const STUDY_PLAN_REFRESH_QUEUE = 'study-plan-refresh';

export interface StudyPlanRefreshPayload {
  userId?: string;
  programId?: string;
}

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
  private examExpiryHandler: ((attemptId: string) => Promise<void>) | null =
    null;
  private emailQueue: Queue<EmailJobPayload> | null = null;
  private emailWorker: Worker<EmailJobPayload> | null = null;
  private emailHandler: ((payload: EmailJobPayload) => Promise<void>) | null =
    null;
  private studyTimeExpiryQueue: Queue<{ sessionId: string }> | null = null;
  private studyTimeExpiryWorker: Worker<{ sessionId: string }> | null = null;
  private studyTimeExpiryHandler:
    ((sessionId: string) => Promise<void>) | null = null;
  private studyPlanRefreshQueue: Queue<StudyPlanRefreshPayload> | null = null;
  private studyPlanRefreshWorker: Worker<StudyPlanRefreshPayload> | null = null;
  private studyPlanRefreshHandler:
    ((payload: StudyPlanRefreshPayload) => Promise<void>) | null = null;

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

  registerStudyTimeExpiryHandler(
    handler: (sessionId: string) => Promise<void>,
  ): void {
    this.studyTimeExpiryHandler = handler;
  }

  registerStudyPlanRefreshHandler(
    handler: (payload: StudyPlanRefreshPayload) => Promise<void>,
  ): void {
    this.studyPlanRefreshHandler = handler;
  }

  async scheduleStudyPlanRefresh(
    userId: string,
    programId?: string,
  ): Promise<void> {
    if (!this.studyPlanRefreshQueue) return;
    try {
      await this.studyPlanRefreshQueue.add(
        'refresh-user-study-plans',
        { userId, programId },
        {
          attempts: 3,
          backoff: { type: 'exponential', delay: 60_000 },
          removeOnComplete: 100,
          removeOnFail: 100,
        },
      );
    } catch (err) {
      this.logger.error(
        `Failed to enqueue study plan refresh for user ${userId}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }

  onModuleInit(): void {
    const connection = this.redisService.getBullConnectionOptions();
    if (!connection) {
      if (process.env.NODE_ENV !== 'test') {
        this.logger.warn(
          'Automatic study plan refresh is disabled because REDIS_URL is not configured',
        );
      }
      return;
    }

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

    this.studyTimeExpiryQueue = new Queue<{ sessionId: string }>(
      STUDY_TIME_EXPIRY_QUEUE,
      { connection },
    );
    this.studyTimeExpiryQueue.on('error', (err) => {
      this.logger.warn(`Study time expiry queue error: ${err.message}`);
    });

    this.studyTimeExpiryWorker = new Worker<{ sessionId: string }>(
      STUDY_TIME_EXPIRY_QUEUE,
      async (job) => {
        if (this.studyTimeExpiryHandler) {
          await this.studyTimeExpiryHandler(job.data.sessionId);
        }
      },
      { connection },
    );
    this.studyTimeExpiryWorker.on('error', (err) => {
      this.logger.warn(`Study time expiry worker error: ${err.message}`);
    });

    this.studyPlanRefreshQueue = new Queue<StudyPlanRefreshPayload>(
      STUDY_PLAN_REFRESH_QUEUE,
      { connection },
    );
    this.studyPlanRefreshQueue.on('error', (err) => {
      this.logger.warn(`Study plan refresh queue error: ${err.message}`);
    });

    this.studyPlanRefreshWorker = new Worker<StudyPlanRefreshPayload>(
      STUDY_PLAN_REFRESH_QUEUE,
      async (job) => {
        if (!this.studyPlanRefreshHandler) {
          throw new Error('Study plan refresh handler is not registered');
        }
        await this.studyPlanRefreshHandler(job.data);
      },
      { connection },
    );
    this.studyPlanRefreshWorker.on('error', (err) => {
      this.logger.warn(`Study plan refresh worker error: ${err.message}`);
    });
    this.studyPlanRefreshWorker.on('failed', (job, err) => {
      this.logger.error(
        `Daily study plan refresh failed${job ? ` (${job.id})` : ''}: ${err.message}`,
      );
    });

    void this.studyPlanRefreshQueue
      .upsertJobScheduler(
        'daily-study-plan-refresh',
        { pattern: '5 0 * * *', tz: 'Asia/Manila' },
        {
          name: 'refresh-study-plans',
          data: {},
          opts: {
            attempts: 3,
            backoff: { type: 'exponential', delay: 60_000 },
            removeOnComplete: 100,
            removeOnFail: 100,
          },
        },
      )
      .catch((err: unknown) => {
        this.logger.error(
          `Unable to schedule daily study plan refresh: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      });
  }

  async onModuleDestroy(): Promise<void> {
    await this.examExpiryWorker?.close().catch(() => undefined);
    await this.examExpiryQueue?.close().catch(() => undefined);
    await this.emailWorker?.close().catch(() => undefined);
    await this.emailQueue?.close().catch(() => undefined);
    await this.studyTimeExpiryWorker?.close().catch(() => undefined);
    await this.studyTimeExpiryQueue?.close().catch(() => undefined);
    await this.studyPlanRefreshWorker?.close().catch(() => undefined);
    await this.studyPlanRefreshQueue?.close().catch(() => undefined);
    this.examExpiryWorker = null;
    this.examExpiryQueue = null;
    this.emailWorker = null;
    this.emailQueue = null;
    this.studyTimeExpiryWorker = null;
    this.studyTimeExpiryQueue = null;
    this.studyPlanRefreshWorker = null;
    this.studyPlanRefreshQueue = null;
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

  async scheduleStudyTimeExpiry(
    sessionId: string,
    delayMs: number,
  ): Promise<void> {
    if (!this.studyTimeExpiryQueue) return;
    try {
      const jobId = `expire-study-${sessionId}`;
      const existing = await this.studyTimeExpiryQueue.getJob(jobId);
      if (existing) {
        await existing.remove().catch(() => undefined);
      }
      await this.studyTimeExpiryQueue.add(
        'expire-study-session',
        { sessionId },
        {
          jobId,
          delay: Math.max(0, delayMs),
          removeOnComplete: true,
          removeOnFail: 100,
        },
      );
    } catch (err) {
      this.logger.warn(
        `Failed to schedule study time expiry for ${sessionId}: ${(err as Error).message}`,
      );
    }
  }

  async cancelStudyTimeExpiry(sessionId: string): Promise<void> {
    if (!this.studyTimeExpiryQueue) return;
    try {
      const job = await this.studyTimeExpiryQueue.getJob(
        `expire-study-${sessionId}`,
      );
      if (job) {
        await job.remove();
      }
    } catch {
      // Best-effort cancellation; expiry handler re-checks DB state.
    }
  }
}
