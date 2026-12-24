import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { and, count, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../db/db.module.js';
import type { Database } from '../../db/index.js';
import {
  learningTimeSessions,
  studySessionEvents,
  subjects,
} from '../../db/schema.js';
import { QueuesService } from '../../infra/redis/queues.service.js';
import { RedisService } from '../../infra/redis/redis.service.js';
import { ContentService } from '../content/content.service.js';
import { CoursesService } from '../courses/courses.service.js';
import { toManilaDateStr } from './learning.service.js';
import type {
  ActivityStudyTimeDto,
  DailyStudyMinutesDto,
  StartTimeSessionDto,
  SubjectStudyTimeDto,
  TimeSessionActivityType,
  TimeSessionDto,
  TimeSessionHistoryDto,
  TimeSessionStatus,
  TimeSessionSummaryDto,
} from './time-session.dto.js';

export const DEFAULT_HEARTBEAT_TIMEOUT_SECONDS = 150;
export const RECOMMENDED_HEARTBEAT_SECONDS = 30;
const MIN_HEARTBEAT_DELTA_SECONDS = 1;

export function getHeartbeatTimeoutSeconds(): number {
  const raw = Number(process.env.STUDY_TIME_HEARTBEAT_TIMEOUT_SECONDS);
  if (Number.isFinite(raw) && raw >= 30 && raw <= 600) {
    return Math.floor(raw);
  }
  return DEFAULT_HEARTBEAT_TIMEOUT_SECONDS;
}

/**
 * Pure server-side interval calculator.
 * Never trusts client timestamps; caps elapsed delta by heartbeat timeout.
 */
export function computeHeartbeatDeltaSeconds(
  lastHeartbeatAt: Date,
  now: Date,
  timeoutSeconds: number,
): { deltaSeconds: number; timedOut: boolean } {
  const rawDeltaMs = now.getTime() - lastHeartbeatAt.getTime();
  if (rawDeltaMs <= 0) {
    return { deltaSeconds: 0, timedOut: false };
  }
  const rawDeltaSeconds = Math.floor(rawDeltaMs / 1000);
  if (rawDeltaSeconds > timeoutSeconds) {
    return { deltaSeconds: 0, timedOut: true };
  }
  if (rawDeltaSeconds < MIN_HEARTBEAT_DELTA_SECONDS) {
    return { deltaSeconds: 0, timedOut: false };
  }
  return {
    deltaSeconds: Math.min(rawDeltaSeconds, timeoutSeconds),
    timedOut: false,
  };
}

export function isSameActivity(
  existing: {
    programId: string | null;
    subjectId: string | null;
    lessonId: string | null;
    activityType: string;
    activityId: string | null;
  },
  incoming: StartTimeSessionDto,
): boolean {
  return (
    (existing.programId ?? null) === (incoming.programId ?? null) &&
    (existing.subjectId ?? null) === (incoming.subjectId ?? null) &&
    (existing.lessonId ?? null) === (incoming.lessonId ?? null) &&
    existing.activityType === incoming.activityType &&
    (existing.activityId ?? null) === (incoming.activityId?.trim() || null)
  );
}

function addDaysManila(dateStr: string, offsetDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + offsetDays))
    .toISOString()
    .slice(0, 10);
}

function parseDateStartUtc(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) - 8 * 60 * 60 * 1000);
}

function parseDateEndUtc(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1) - 8 * 60 * 60 * 1000 - 1);
}

function assertDateString(value: string, fieldName: string): void {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value
  ) {
    throw new BadRequestException(
      `${fieldName} must be a valid YYYY-MM-DD date`,
    );
  }
}

export interface UserProgramTimeMetrics {
  activeMinutesToday: number;
  activeMinutes7d: number;
  sessions7d: number;
  activeDays7d: number;
  averageSessionMinutes: number;
  bySubjectMinutes7d: Map<string, number>;
  lastSessionAt: Date | null;
}

type SessionRow = typeof learningTimeSessions.$inferSelect;

@Injectable()
export class TimeSessionService implements OnModuleInit {
  private readonly logger = new Logger(TimeSessionService.name);

  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database | null,
    private readonly coursesService: CoursesService,
    private readonly contentService: ContentService,
    private readonly redisService: RedisService,
    private readonly queuesService: QueuesService,
  ) {}

  onModuleInit(): void {
    this.queuesService.registerStudyTimeExpiryHandler(async (sessionId) => {
      await this.expireStaleSession(sessionId);
    });
  }

  async clearRuntimeStateForAccountDeletion(userId: string): Promise<void> {
    await this.redisService.deleteActiveTimeSession(userId);
  }

  private requireDb(): Database {
    if (!this.db) {
      throw new ServiceUnavailableException('Database is not configured');
    }
    return this.db;
  }

  private toDto(
    row: SessionRow,
    now = new Date(),
    deduplicated?: boolean,
  ): TimeSessionDto {
    const dto: TimeSessionDto = {
      id: row.id,
      programId: row.programId,
      subjectId: row.subjectId,
      lessonId: row.lessonId,
      activityType: row.activityType as TimeSessionActivityType,
      activityId: row.activityId,
      status: row.status as TimeSessionStatus,
      startedAt: row.startedAt.toISOString(),
      lastHeartbeatAt: row.lastHeartbeatAt.toISOString(),
      pausedAt: row.pausedAt ? row.pausedAt.toISOString() : null,
      endedAt: row.endedAt ? row.endedAt.toISOString() : null,
      activeSeconds: row.activeSeconds,
      serverTime: now.toISOString(),
      heartbeatTimeoutSeconds: getHeartbeatTimeoutSeconds(),
      recommendedHeartbeatSeconds: RECOMMENDED_HEARTBEAT_SECONDS,
    };
    if (deduplicated !== undefined) {
      dto.deduplicated = deduplicated;
    }
    return dto;
  }

  private async validateAccess(
    userId: string,
    dto: StartTimeSessionDto,
  ): Promise<{
    programId: string | null;
    subjectId: string | null;
    lessonId: string | null;
  }> {
    let programId = dto.programId ?? null;
    let subjectId = dto.subjectId ?? null;
    const lessonId = dto.lessonId ?? null;

    if (programId) {
      const program = await this.coursesService.findActiveProgram(programId);
      if (!program) {
        throw new NotFoundException('Program not found');
      }
      const registered = await this.coursesService.isRegistered(
        userId,
        programId,
      );
      if (!registered) {
        throw new ForbiddenException('Program registration required');
      }
    }

    if (lessonId) {
      const lesson = await this.contentService.findAccessibleLesson(
        userId,
        lessonId,
      );
      if (!lesson) {
        throw new NotFoundException('Lesson not found');
      }
      if (!lesson.unlocked) {
        throw new ForbiddenException(
          'Lesson access requires an active subscription',
        );
      }
      if (
        !programId &&
        'programId' in lesson &&
        typeof lesson.programId === 'string'
      ) {
        programId = lesson.programId;
      }
      if (
        !subjectId &&
        'subjectId' in lesson &&
        typeof lesson.subjectId === 'string'
      ) {
        subjectId = lesson.subjectId;
      }
    }

    if (subjectId && !programId) {
      const [sub] = await this.requireDb()
        .select({ id: subjects.id, programId: subjects.programId })
        .from(subjects)
        .where(eq(subjects.id, subjectId))
        .limit(1);
      if (!sub) {
        throw new NotFoundException('Subject not found');
      }
      programId = sub.programId;
      const registered = await this.coursesService.isRegistered(
        userId,
        programId,
      );
      if (!registered) {
        throw new ForbiddenException('Program registration required');
      }
    }

    return { programId, subjectId, lessonId };
  }

  private async expireIfStaleRow(
    row: SessionRow,
    now: Date,
  ): Promise<SessionRow> {
    if (row.status !== 'active') return row;
    const timeoutSeconds = getHeartbeatTimeoutSeconds();
    const elapsedMs = now.getTime() - row.lastHeartbeatAt.getTime();
    if (elapsedMs <= timeoutSeconds * 1000) return row;

    const db = this.requireDb();
    const updated = await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(learningTimeSessions)
        .where(eq(learningTimeSessions.id, row.id))
        .limit(1);
      if (!current || current.status !== 'active') return current ?? row;
      if (
        now.getTime() - current.lastHeartbeatAt.getTime() <=
        timeoutSeconds * 1000
      ) {
        return current;
      }
      const [expired] = await tx
        .update(learningTimeSessions)
        .set({
          status: 'expired',
          endedAt: current.lastHeartbeatAt,
          updatedAt: now,
        })
        .where(eq(learningTimeSessions.id, row.id))
        .returning();
      await tx.insert(studySessionEvents).values({
        sessionId: row.id,
        eventType: 'expired',
        occurredAt: now,
        metadata: { reason: 'heartbeat_timeout', timeoutSeconds },
      });
      return expired;
    });

    await this.redisService.deleteActiveTimeSession(row.userId);
    this.logger.log(`Expired stale study time session=${row.id}`);
    return updated;
  }

  async expireStaleSession(sessionId: string, now = new Date()): Promise<void> {
    const db = this.requireDb();
    const [row] = await db
      .select()
      .from(learningTimeSessions)
      .where(eq(learningTimeSessions.id, sessionId))
      .limit(1);
    if (!row) return;
    await this.expireIfStaleRow(row, now);
  }

  async startSession(
    userId: string,
    dto: StartTimeSessionDto,
    now = new Date(),
  ): Promise<TimeSessionDto> {
    const resolved = await this.validateAccess(userId, dto);
    const db = this.requireDb();
    const timeoutSeconds = getHeartbeatTimeoutSeconds();
    const idempotencyKey = dto.idempotencyKey?.trim() || null;
    const activityId = dto.activityId?.trim() || null;

    const result = await db.transaction(async (tx) => {
      // Serialize concurrent start attempts per user across tabs/requests
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${`study-time-start:${userId}`}))`,
      );

      // 1. Check idempotency key first
      if (idempotencyKey) {
        const [existingByKey] = await tx
          .select()
          .from(learningTimeSessions)
          .where(
            and(
              eq(learningTimeSessions.userId, userId),
              eq(learningTimeSessions.idempotencyKey, idempotencyKey),
            ),
          )
          .limit(1);
        if (existingByKey) {
          return { row: existingByKey, deduplicated: true, switched: false };
        }
      }

      // 2. Check for existing active session
      const activeRows = await tx
        .select()
        .from(learningTimeSessions)
        .where(
          and(
            eq(learningTimeSessions.userId, userId),
            eq(learningTimeSessions.status, 'active'),
          ),
        )
        .orderBy(desc(learningTimeSessions.lastHeartbeatAt));

      for (const active of activeRows) {
        const elapsedMs = now.getTime() - active.lastHeartbeatAt.getTime();
        if (elapsedMs > timeoutSeconds * 1000) {
          await tx
            .update(learningTimeSessions)
            .set({
              status: 'expired',
              endedAt: active.lastHeartbeatAt,
              updatedAt: now,
            })
            .where(eq(learningTimeSessions.id, active.id));
          await tx.insert(studySessionEvents).values({
            sessionId: active.id,
            eventType: 'expired',
            occurredAt: now,
            metadata: { reason: 'heartbeat_timeout_on_start' },
          });
          continue;
        }

        // Same activity -> deduplicate across multiple tabs
        if (
          isSameActivity(active, {
            programId: resolved.programId ?? undefined,
            subjectId: resolved.subjectId ?? undefined,
            lessonId: resolved.lessonId ?? undefined,
            activityType: dto.activityType,
            activityId: dto.activityId,
          })
        ) {
          return { row: active, deduplicated: true, switched: false };
        }

        // Switching activity/subject -> pause previous active session
        const { deltaSeconds } = computeHeartbeatDeltaSeconds(
          active.lastHeartbeatAt,
          now,
          timeoutSeconds,
        );
        await tx
          .update(learningTimeSessions)
          .set({
            status: 'paused',
            pausedAt: now,
            lastHeartbeatAt: now,
            activeSeconds: active.activeSeconds + deltaSeconds,
            updatedAt: now,
          })
          .where(eq(learningTimeSessions.id, active.id));
        await tx.insert(studySessionEvents).values({
          sessionId: active.id,
          eventType: 'paused',
          occurredAt: now,
          metadata: { reason: 'activity_switched' },
        });
      }

      // 3. Create new active session
      const [created] = await tx
        .insert(learningTimeSessions)
        .values({
          userId,
          programId: resolved.programId,
          subjectId: resolved.subjectId,
          lessonId: resolved.lessonId,
          activityType: dto.activityType,
          activityId,
          status: 'active',
          idempotencyKey,
          startedAt: now,
          lastHeartbeatAt: now,
          activeSeconds: 0,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      await tx.insert(studySessionEvents).values({
        sessionId: created.id,
        eventType: 'started',
        occurredAt: now,
        clientEventId: idempotencyKey,
        metadata: { activityType: dto.activityType },
      });

      return {
        row: created,
        deduplicated: false,
        switched: activeRows.length > 0,
      };
    });

    const out = this.toDto(result.row, now, result.deduplicated);
    if (result.row.status === 'active') {
      await this.redisService.setActiveTimeSession(
        userId,
        out,
        timeoutSeconds + 60,
      );
      await this.queuesService.scheduleStudyTimeExpiry(
        result.row.id,
        (timeoutSeconds + 10) * 1000,
      );
    }

    if (result.deduplicated) {
      this.logger.log(`Deduplicated study time session=${result.row.id}`);
    } else {
      this.logger.log(
        `Started study time session=${result.row.id} activity=${dto.activityType} switched=${result.switched}`,
      );
    }
    return out;
  }

  async getActiveSession(
    userId: string,
    now = new Date(),
  ): Promise<TimeSessionDto | null> {
    const db = this.requireDb();
    const [row] = await db
      .select()
      .from(learningTimeSessions)
      .where(
        and(
          eq(learningTimeSessions.userId, userId),
          inArray(learningTimeSessions.status, ['active', 'paused']),
        ),
      )
      .orderBy(desc(learningTimeSessions.updatedAt))
      .limit(1);

    if (!row) {
      await this.redisService.deleteActiveTimeSession(userId);
      return null;
    }

    const checked = await this.expireIfStaleRow(row, now);
    if (checked.status === 'expired') {
      return null;
    }
    return this.toDto(checked, now);
  }

  private async getOwnedSession(
    userId: string,
    sessionId: string,
  ): Promise<SessionRow> {
    const [row] = await this.requireDb()
      .select()
      .from(learningTimeSessions)
      .where(eq(learningTimeSessions.id, sessionId))
      .limit(1);
    if (!row || row.userId !== userId) {
      throw new NotFoundException('Study time session not found');
    }
    return row;
  }

  async heartbeat(
    userId: string,
    sessionId: string,
    clientEventId?: string,
    now = new Date(),
  ): Promise<TimeSessionDto> {
    const db = this.requireDb();
    const timeoutSeconds = getHeartbeatTimeoutSeconds();
    const eventKey = clientEventId?.trim() || null;

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(learningTimeSessions)
        .where(eq(learningTimeSessions.id, sessionId))
        .limit(1);
      if (!row || row.userId !== userId) {
        throw new NotFoundException('Study time session not found');
      }

      if (eventKey) {
        const [dupEvent] = await tx
          .select({ id: studySessionEvents.id })
          .from(studySessionEvents)
          .where(
            and(
              eq(studySessionEvents.sessionId, sessionId),
              eq(studySessionEvents.clientEventId, eventKey),
            ),
          )
          .limit(1);
        if (dupEvent) {
          return { row, duplicate: true };
        }
      }

      if (row.status !== 'active') {
        return { row, duplicate: false };
      }

      const { deltaSeconds, timedOut } = computeHeartbeatDeltaSeconds(
        row.lastHeartbeatAt,
        now,
        timeoutSeconds,
      );

      if (timedOut) {
        const [expired] = await tx
          .update(learningTimeSessions)
          .set({
            status: 'expired',
            endedAt: row.lastHeartbeatAt,
            updatedAt: now,
          })
          .where(eq(learningTimeSessions.id, sessionId))
          .returning();
        await tx.insert(studySessionEvents).values({
          sessionId,
          eventType: 'expired',
          occurredAt: now,
          metadata: { reason: 'heartbeat_timeout' },
        });
        return { row: expired, duplicate: false };
      }

      const [next] = await tx
        .update(learningTimeSessions)
        .set({
          activeSeconds: row.activeSeconds + deltaSeconds,
          lastHeartbeatAt: now,
          updatedAt: now,
        })
        .where(eq(learningTimeSessions.id, sessionId))
        .returning();

      await tx.insert(studySessionEvents).values({
        sessionId,
        eventType: 'heartbeat',
        occurredAt: now,
        clientEventId: eventKey,
        metadata: { deltaSeconds },
      });

      return { row: next, duplicate: false };
    });

    const dto = this.toDto(updated.row, now, updated.duplicate);
    if (updated.row.status === 'active') {
      await this.redisService.setActiveTimeSession(
        userId,
        dto,
        timeoutSeconds + 60,
      );
      await this.queuesService.scheduleStudyTimeExpiry(
        sessionId,
        (timeoutSeconds + 10) * 1000,
      );
    } else {
      await this.redisService.deleteActiveTimeSession(userId);
      await this.queuesService.cancelStudyTimeExpiry(sessionId);
    }
    return dto;
  }

  async pauseSession(
    userId: string,
    sessionId: string,
    clientEventId?: string,
    now = new Date(),
  ): Promise<TimeSessionDto> {
    const db = this.requireDb();
    const timeoutSeconds = getHeartbeatTimeoutSeconds();
    const eventKey = clientEventId?.trim() || null;

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(learningTimeSessions)
        .where(eq(learningTimeSessions.id, sessionId))
        .limit(1);
      if (!row || row.userId !== userId) {
        throw new NotFoundException('Study time session not found');
      }
      if (row.status === 'paused' || row.status !== 'active') {
        return row;
      }

      const { deltaSeconds, timedOut } = computeHeartbeatDeltaSeconds(
        row.lastHeartbeatAt,
        now,
        timeoutSeconds,
      );

      if (timedOut) {
        const [expired] = await tx
          .update(learningTimeSessions)
          .set({
            status: 'expired',
            endedAt: row.lastHeartbeatAt,
            updatedAt: now,
          })
          .where(eq(learningTimeSessions.id, sessionId))
          .returning();
        await tx.insert(studySessionEvents).values({
          sessionId,
          eventType: 'expired',
          occurredAt: now,
          metadata: { reason: 'heartbeat_timeout_on_pause' },
        });
        return expired;
      }

      const [paused] = await tx
        .update(learningTimeSessions)
        .set({
          status: 'paused',
          pausedAt: now,
          lastHeartbeatAt: now,
          activeSeconds: row.activeSeconds + deltaSeconds,
          updatedAt: now,
        })
        .where(eq(learningTimeSessions.id, sessionId))
        .returning();

      await tx.insert(studySessionEvents).values({
        sessionId,
        eventType: 'paused',
        occurredAt: now,
        clientEventId: eventKey,
        metadata: { deltaSeconds },
      });

      return paused;
    });

    await this.queuesService.cancelStudyTimeExpiry(sessionId);
    const dto = this.toDto(updated, now);
    if (updated.status === 'paused') {
      await this.redisService.setActiveTimeSession(userId, dto, 3600);
    } else {
      await this.redisService.deleteActiveTimeSession(userId);
    }
    return dto;
  }

  async resumeSession(
    userId: string,
    sessionId: string,
    clientEventId?: string,
    now = new Date(),
  ): Promise<TimeSessionDto> {
    const db = this.requireDb();
    const timeoutSeconds = getHeartbeatTimeoutSeconds();
    const eventKey = clientEventId?.trim() || null;

    const updated = await db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${`study-time-start:${userId}`}))`,
      );

      const [row] = await tx
        .select()
        .from(learningTimeSessions)
        .where(eq(learningTimeSessions.id, sessionId))
        .limit(1);
      if (!row || row.userId !== userId) {
        throw new NotFoundException('Study time session not found');
      }
      if (row.status === 'active') {
        return row;
      }
      if (row.status !== 'paused') {
        throw new BadRequestException(
          `Cannot resume session in status "${row.status}"`,
        );
      }

      // Pause any other active session for this user
      const others = await tx
        .select()
        .from(learningTimeSessions)
        .where(
          and(
            eq(learningTimeSessions.userId, userId),
            eq(learningTimeSessions.status, 'active'),
          ),
        );
      for (const other of others) {
        if (other.id === sessionId) continue;
        await tx
          .update(learningTimeSessions)
          .set({ status: 'paused', pausedAt: now, updatedAt: now })
          .where(eq(learningTimeSessions.id, other.id));
      }

      const [resumed] = await tx
        .update(learningTimeSessions)
        .set({
          status: 'active',
          pausedAt: null,
          lastHeartbeatAt: now,
          updatedAt: now,
        })
        .where(eq(learningTimeSessions.id, sessionId))
        .returning();

      await tx.insert(studySessionEvents).values({
        sessionId,
        eventType: 'resumed',
        occurredAt: now,
        clientEventId: eventKey,
      });

      return resumed;
    });

    const dto = this.toDto(updated, now);
    await this.redisService.setActiveTimeSession(
      userId,
      dto,
      timeoutSeconds + 60,
    );
    await this.queuesService.scheduleStudyTimeExpiry(
      sessionId,
      (timeoutSeconds + 10) * 1000,
    );
    return dto;
  }

  async stopSession(
    userId: string,
    sessionId: string,
    clientEventId?: string,
    now = new Date(),
  ): Promise<TimeSessionDto> {
    const db = this.requireDb();
    const timeoutSeconds = getHeartbeatTimeoutSeconds();
    const eventKey = clientEventId?.trim() || null;

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(learningTimeSessions)
        .where(eq(learningTimeSessions.id, sessionId))
        .limit(1);
      if (!row || row.userId !== userId) {
        throw new NotFoundException('Study time session not found');
      }
      if (
        row.status === 'completed' ||
        row.status === 'expired' ||
        row.status === 'abandoned'
      ) {
        return row;
      }

      const deltaSeconds =
        row.status === 'active'
          ? computeHeartbeatDeltaSeconds(
              row.lastHeartbeatAt,
              now,
              timeoutSeconds,
            ).deltaSeconds
          : 0;

      const [stopped] = await tx
        .update(learningTimeSessions)
        .set({
          status: 'completed',
          pausedAt: null,
          endedAt: now,
          lastHeartbeatAt: now,
          activeSeconds: row.activeSeconds + deltaSeconds,
          updatedAt: now,
        })
        .where(eq(learningTimeSessions.id, sessionId))
        .returning();

      await tx.insert(studySessionEvents).values({
        sessionId,
        eventType: 'stopped',
        occurredAt: now,
        clientEventId: eventKey,
        metadata: { deltaSeconds },
      });

      return stopped;
    });

    await this.redisService.deleteActiveTimeSession(userId);
    await this.queuesService.cancelStudyTimeExpiry(sessionId);
    this.logger.log(
      `Stopped study time session=${sessionId} activeSeconds=${updated.activeSeconds}`,
    );
    return this.toDto(updated, now);
  }

  async getSummary(
    userId: string,
    options?: {
      programId?: string;
      from?: string;
      to?: string;
      activityType?: TimeSessionActivityType;
    },
    now = new Date(),
  ): Promise<TimeSessionSummaryDto> {
    const db = this.requireDb();
    const todayStr = toManilaDateStr(now);
    const toDate = options?.to?.trim() || todayStr;
    const fromDate = options?.from?.trim() || addDaysManila(toDate, -6);

    assertDateString(fromDate, 'from');
    assertDateString(toDate, 'to');
    if (fromDate > toDate) {
      throw new BadRequestException('from date must be on or before to date');
    }

    const fromUtc = parseDateStartUtc(fromDate);
    const toUtc = parseDateEndUtc(toDate);

    const filters = [
      eq(learningTimeSessions.userId, userId),
      gte(learningTimeSessions.startedAt, fromUtc),
      lte(learningTimeSessions.startedAt, toUtc),
    ];
    if (options?.programId) {
      filters.push(eq(learningTimeSessions.programId, options.programId));
    }
    if (options?.activityType) {
      filters.push(
        eq(learningTimeSessions.activityType, options.activityType),
      );
    }

    const rows = await db
      .select()
      .from(learningTimeSessions)
      .where(and(...filters))
      .orderBy(desc(learningTimeSessions.startedAt));

    const subjectIds = Array.from(
      new Set(
        rows.map((r) => r.subjectId).filter((id): id is string => Boolean(id)),
      ),
    );
    const subjectRows =
      subjectIds.length > 0
        ? await db
            .select({
              id: subjects.id,
              code: subjects.code,
              name: subjects.name,
            })
            .from(subjects)
            .where(inArray(subjects.id, subjectIds))
        : [];
    const subjectMap = new Map(subjectRows.map((s) => [s.id, s]));

    const weekStartStr = addDaysManila(todayStr, -6);
    const dayMap = new Map<string, { seconds: number; count: number }>();
    const subjectAgg = new Map<string, SubjectStudyTimeDto>();
    const activityAgg = new Map<
      TimeSessionActivityType,
      ActivityStudyTimeDto
    >();

    let todaySeconds = 0;
    let weekSeconds = 0;
    let totalSeconds = 0;

    // Seed days in range for clean chart series (capped at 90 days)
    let cursor = fromDate;
    let safety = 0;
    while (cursor <= toDate && safety < 90) {
      dayMap.set(cursor, { seconds: 0, count: 0 });
      cursor = addDaysManila(cursor, 1);
      safety += 1;
    }

    for (const row of rows) {
      const sec = Math.max(0, row.activeSeconds);
      const dayStr = toManilaDateStr(row.startedAt);
      totalSeconds += sec;
      if (dayStr === todayStr) todaySeconds += sec;
      if (dayStr >= weekStartStr && dayStr <= todayStr) weekSeconds += sec;

      const dayEntry = dayMap.get(dayStr) ?? { seconds: 0, count: 0 };
      dayEntry.seconds += sec;
      dayEntry.count += 1;
      dayMap.set(dayStr, dayEntry);

      const subKey = row.subjectId ?? '__unassigned__';
      const subInfo = row.subjectId ? subjectMap.get(row.subjectId) : undefined;
      const existingSub = subjectAgg.get(subKey) ?? {
        subjectId: row.subjectId,
        subjectCode: subInfo?.code ?? 'GEN',
        subjectName: subInfo?.name ?? 'General Study',
        activeSeconds: 0,
        activeMinutes: 0,
        sessionCount: 0,
      };
      existingSub.activeSeconds += sec;
      existingSub.sessionCount += 1;
      subjectAgg.set(subKey, existingSub);

      const actType = row.activityType as TimeSessionActivityType;
      const existingAct = activityAgg.get(actType) ?? {
        activityType: actType,
        activeSeconds: 0,
        activeMinutes: 0,
        sessionCount: 0,
      };
      existingAct.activeSeconds += sec;
      existingAct.sessionCount += 1;
      activityAgg.set(actType, existingAct);
    }

    const byDay: DailyStudyMinutesDto[] = Array.from(dayMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, info]) => ({
        date,
        activeSeconds: info.seconds,
        activeMinutes: Math.round(info.seconds / 60),
        sessionCount: info.count,
      }));

    const bySubject = Array.from(subjectAgg.values())
      .map((s) => ({
        subjectId: s.subjectId,
        subjectCode: s.subjectCode,
        subjectName: s.subjectName,
        activeSeconds: s.activeSeconds,
        activeMinutes: Math.round(s.activeSeconds / 60),
        sessionCount: s.sessionCount,
      }))
      .sort((a, b) => b.activeSeconds - a.activeSeconds);

    const byActivityType = Array.from(activityAgg.values())
      .map((a) => ({
        activityType: a.activityType,
        activeSeconds: a.activeSeconds,
        activeMinutes: Math.round(a.activeSeconds / 60),
        sessionCount: a.sessionCount,
      }))
      .sort((a, b) => b.activeSeconds - a.activeSeconds);

    const activeDaysCount = byDay.filter((d) => d.activeSeconds > 0).length;
    const totalSessions = rows.length;

    return {
      fromDate,
      toDate,
      todayActiveSeconds: todaySeconds,
      todayActiveMinutes: Math.round(todaySeconds / 60),
      weekActiveSeconds: weekSeconds,
      weekActiveMinutes: Math.round(weekSeconds / 60),
      totalActiveSeconds: totalSeconds,
      totalActiveMinutes: Math.round(totalSeconds / 60),
      totalSessions,
      averageSessionMinutes:
        totalSessions > 0 ? Math.round(totalSeconds / 60 / totalSessions) : 0,
      activeDaysCount,
      byDay,
      bySubject,
      byActivityType,
    };
  }

  async getHistory(
    userId: string,
    options?: { programId?: string; page?: number; limit?: number },
    now = new Date(),
  ): Promise<TimeSessionHistoryDto> {
    const db = this.requireDb();
    const page = Math.max(1, Math.floor(options?.page ?? 1));
    const limit = Math.min(50, Math.max(1, Math.floor(options?.limit ?? 20)));
    const offset = (page - 1) * limit;

    const filters = [eq(learningTimeSessions.userId, userId)];
    if (options?.programId) {
      filters.push(eq(learningTimeSessions.programId, options.programId));
    }

    const [rows, totalRows] = await Promise.all([
      db
        .select()
        .from(learningTimeSessions)
        .where(and(...filters))
        .orderBy(desc(learningTimeSessions.startedAt))
        .limit(limit)
        .offset(offset),
      db
        .select({ total: count() })
        .from(learningTimeSessions)
        .where(and(...filters)),
    ]);

    const total = Number(totalRows[0]?.total ?? 0);
    return {
      items: rows.map((r) => this.toDto(r, now)),
      page,
      limit,
      total,
      hasMore: offset + rows.length < total,
    };
  }

  /**
   * Public cross-module read API consumed by ProgressModule.
   * Keeps study-session storage encapsulated inside LearningModule.
   */
  async getUserProgramTimeMetrics(
    userId: string,
    programId: string,
    days = 7,
    now = new Date(),
  ): Promise<UserProgramTimeMetrics> {
    const db = this.requireDb();
    const todayStr = toManilaDateStr(now);
    const fromDate = addDaysManila(todayStr, -(Math.max(1, days) - 1));
    const fromUtc = parseDateStartUtc(fromDate);

    const rows = await db
      .select()
      .from(learningTimeSessions)
      .where(
        and(
          eq(learningTimeSessions.userId, userId),
          eq(learningTimeSessions.programId, programId),
          gte(learningTimeSessions.startedAt, fromUtc),
        ),
      )
      .orderBy(desc(learningTimeSessions.startedAt));

    const activeDaySet = new Set<string>();
    const bySubjectSec = new Map<string, number>();
    let todaySec = 0;
    let totalSec = 0;

    for (const row of rows) {
      const sec = Math.max(0, row.activeSeconds);
      totalSec += sec;
      const dayStr = toManilaDateStr(row.startedAt);
      if (dayStr === todayStr) todaySec += sec;
      if (sec > 0) activeDaySet.add(dayStr);
      if (row.subjectId) {
        bySubjectSec.set(
          row.subjectId,
          (bySubjectSec.get(row.subjectId) ?? 0) + sec,
        );
      }
    }

    const bySubjectMinutes7d = new Map<string, number>();
    for (const [subId, sec] of bySubjectSec.entries()) {
      bySubjectMinutes7d.set(subId, Math.round(sec / 60));
    }

    return {
      activeMinutesToday: Math.round(todaySec / 60),
      activeMinutes7d: Math.round(totalSec / 60),
      sessions7d: rows.length,
      activeDays7d: activeDaySet.size,
      averageSessionMinutes:
        rows.length > 0 ? Math.round(totalSec / 60 / rows.length) : 0,
      bySubjectMinutes7d,
      lastSessionAt: rows[0]?.startedAt ?? null,
    };
  }
}
