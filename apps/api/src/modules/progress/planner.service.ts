import {
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { and, asc, desc, eq, gte, isNull, lte } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../db/db.module.js';
import type { Database } from '../../db/index.js';
import {
  studyPlanItems,
  studySessions,
  studySubjectTargets,
} from '../../db/schema.js';
import { LearningService, toManilaDateStr } from '../learning/learning.service.js';
import { UsersService } from '../users/users.service.js';
import type {
  CreateStudyPlanItemDto,
  LogStudySessionDto,
  StudyPlanItemDto,
  StudyPlannerDto,
  UpdateSubjectTargetDto,
  WeakTopicDto,
} from './planner.dto.js';
import { ProgressService } from './progress.service.js';

function addDaysManila(baseDateStr: string, offsetDays: number): string {
  const [y, m, d] = baseDateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays));
  return dt.toISOString().slice(0, 10);
}

function diffDays(fromDateStr: string, toDateStr: string): number {
  const from = new Date(`${fromDateStr}T00:00:00Z`).getTime();
  const to = new Date(`${toDateStr}T00:00:00Z`).getTime();
  return Math.max(0, Math.ceil((to - from) / 86_400_000));
}

@Injectable()
export class PlannerService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database | null,
    private readonly progressService: ProgressService,
    private readonly learningService: LearningService,
    private readonly usersService: UsersService,
  ) {}

  private requireDb(): Database {
    if (!this.db) {
      throw new ServiceUnavailableException('Database is not configured');
    }
    return this.db;
  }

  async getStudyPlanner(
    userId: string,
    programId: string,
    now = new Date(),
  ): Promise<StudyPlannerDto> {
    const db = this.requireDb();
    const todayStr = toManilaDateStr(now);
    const weekEndStr = addDaysManila(todayStr, 6);
    const sevenDaysAgo = new Date(now.getTime() - 6 * 86_400_000);

    const [
      progress,
      user,
      season,
      overview,
      targetRows,
      planRows,
      sessionRows,
    ] = await Promise.all([
      this.progressService.getProgramProgress(userId, programId),
      this.usersService.findById(userId),
      this.progressService.getCurrentProgramSeason(programId),
      this.learningService.getProgramOverview(userId, programId),
      db
        .select()
        .from(studySubjectTargets)
        .where(
          and(
            eq(studySubjectTargets.userId, userId),
            eq(studySubjectTargets.programId, programId),
          ),
        ),
      db
        .select()
        .from(studyPlanItems)
        .where(
          and(
            eq(studyPlanItems.userId, userId),
            eq(studyPlanItems.programId, programId),
            gte(studyPlanItems.scheduledDate, todayStr),
            lte(studyPlanItems.scheduledDate, weekEndStr),
          ),
        )
        .orderBy(asc(studyPlanItems.scheduledDate), asc(studyPlanItems.createdAt)),
      db
        .select()
        .from(studySessions)
        .where(
          and(
            eq(studySessions.userId, userId),
            eq(studySessions.programId, programId),
          ),
        )
        .orderBy(desc(studySessions.completedAt))
        .limit(20),
    ]);

    const boardExamDate =
      user?.targetExamDate ?? season?.boardExamDate ?? null;
    const daysUntilExam = boardExamDate
      ? diffDays(todayStr, boardExamDate)
      : null;

    const targetMap = new Map(
      targetRows.map((row) => [row.subjectCode, row]),
    );

    const loggedBySubjectThisWeek = new Map<string, number>();
    const activeDaySet = new Set<string>();
    let weeklyMinutesLogged = 0;

    for (const session of sessionRows) {
      if (session.completedAt >= sevenDaysAgo) {
        weeklyMinutesLogged += session.durationMinutes;
        loggedBySubjectThisWeek.set(
          session.subjectCode,
          (loggedBySubjectThisWeek.get(session.subjectCode) ?? 0) +
            session.durationMinutes,
        );
        activeDaySet.add(toManilaDateStr(session.completedAt));
      }
    }
    if (progress.checkedInToday) {
      activeDaySet.add(todayStr);
    }

    const consistencyPctLast7Days = Math.min(
      100,
      Math.round(
        (Math.max(activeDaySet.size, Math.min(7, progress.streakCount)) / 7) *
          100,
      ),
    );

    const weakTopics: WeakTopicDto[] = progress.subjects
      .map((sub) => {
        const priority: 'high' | 'medium' | 'low' =
          sub.masteryPct < 50 ? 'high' : sub.masteryPct < 75 ? 'medium' : 'low';
        const reason =
          sub.lessonsCompleted === 0
            ? 'No lessons completed yet in this subject.'
            : sub.masteryPct < 50
              ? `Low mastery (${sub.masteryPct}%) — prioritize lessons and practice drills.`
              : sub.masteryPct < 75
                ? `Moderate mastery (${sub.masteryPct}%) — reinforce with timed practice.`
                : `Strong mastery (${sub.masteryPct}%) — maintain with periodic review.`;
        return {
          subjectCode: sub.subjectCode,
          subjectName: sub.subjectName,
          masteryPct: sub.masteryPct,
          lessonsCompleted: sub.lessonsCompleted,
          lessonsTotal: sub.lessonsTotal,
          examAccuracyPct: progress.averageExamPct,
          priority,
          reason,
        };
      })
      .sort((a, b) => a.masteryPct - b.masteryPct);

    const subjectTargets = progress.subjects.map((sub) => {
      const saved = targetMap.get(sub.subjectCode);
      return {
        subjectCode: sub.subjectCode,
        subjectName: sub.subjectName,
        weeklyTargetMinutes: saved?.weeklyTargetMinutes ?? 180,
        targetMasteryPct: saved?.targetMasteryPct ?? 80,
        loggedMinutesThisWeek:
          loggedBySubjectThisWeek.get(sub.subjectCode) ?? 0,
        masteryPct: sub.masteryPct,
      };
    });

    const weeklyMinutesTarget = subjectTargets.reduce(
      (sum, t) => sum + t.weeklyTargetMinutes,
      0,
    );
    const weeklyCompletionPct =
      weeklyMinutesTarget > 0
        ? Math.min(
            100,
            Math.round((weeklyMinutesLogged / weeklyMinutesTarget) * 100),
          )
        : 0;

    const recommendations: string[] = [];
    const weakest = weakTopics[0];
    if (weakest) {
      recommendations.push(
        `Prioritize ${weakest.subjectCode} (${weakest.subjectName}) — current mastery is ${weakest.masteryPct}%.`,
      );
    }
    const incompleteLesson = overview.lessons.find(
      (l) => !l.locked && !l.completed,
    );
    if (incompleteLesson) {
      recommendations.push(
        `Next recommended lesson: "${incompleteLesson.title}" (${incompleteLesson.subjectCode}).`,
      );
    }
    if (daysUntilExam !== null) {
      if (daysUntilExam <= 30) {
        recommendations.push(
          `${daysUntilExam} days until board exam — shift 50% of weekly time to Timed Practice and Mock Exams.`,
        );
      } else {
        recommendations.push(
          `${daysUntilExam} days until board exam — aim for ${Math.max(60, Math.round(weeklyMinutesTarget / 7))} min/day to stay ahead of schedule.`,
        );
      }
    }
    if (planRows.length === 0) {
      recommendations.push(
        'Generate an adaptive 7-day study schedule to automatically balance weak topics across this week.',
      );
    }

    return {
      programId: progress.programId,
      programCode: progress.programCode,
      programName: progress.programName,
      boardExamDate,
      daysUntilExam,
      streakCount: progress.streakCount,
      consistencyPctLast7Days,
      weeklyMinutesLogged,
      weeklyMinutesTarget,
      weeklyCompletionPct,
      weakTopics,
      subjectTargets,
      schedule: planRows.map((row) => ({
        id: row.id,
        subjectCode: row.subjectCode,
        title: row.title,
        itemType: row.itemType,
        scheduledDate: row.scheduledDate,
        targetMinutes: row.targetMinutes,
        completedAt: row.completedAt ? row.completedAt.toISOString() : null,
        isAutoGenerated: row.isAutoGenerated,
      })),
      recentSessions: sessionRows.slice(0, 10).map((row) => ({
        id: row.id,
        subjectCode: row.subjectCode,
        activityType: row.activityType,
        durationMinutes: row.durationMinutes,
        notes: row.notes ?? null,
        startedAt: row.startedAt.toISOString(),
        completedAt: row.completedAt.toISOString(),
      })),
      recommendations,
    };
  }

  async upsertSubjectTarget(
    userId: string,
    programId: string,
    dto: UpdateSubjectTargetDto,
  ): Promise<StudyPlannerDto> {
    const db = this.requireDb();
    await db
      .insert(studySubjectTargets)
      .values({
        userId,
        programId,
        subjectCode: dto.subjectCode.trim(),
        weeklyTargetMinutes: dto.weeklyTargetMinutes,
        targetMasteryPct: dto.targetMasteryPct,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [
          studySubjectTargets.userId,
          studySubjectTargets.programId,
          studySubjectTargets.subjectCode,
        ],
        set: {
          weeklyTargetMinutes: dto.weeklyTargetMinutes,
          targetMasteryPct: dto.targetMasteryPct,
          updatedAt: new Date(),
        },
      });
    return this.getStudyPlanner(userId, programId);
  }

  async generateAdaptiveSchedule(
    userId: string,
    programId: string,
    dailyMinutes = 90,
  ): Promise<StudyPlannerDto> {
    const db = this.requireDb();
    const todayStr = toManilaDateStr();
    const current = await this.getStudyPlanner(userId, programId);
    const overview = await this.learningService.getProgramOverview(
      userId,
      programId,
    );

    const prioritizedSubjects =
      current.weakTopics.length > 0
        ? current.weakTopics
        : [
            {
              subjectCode: current.programCode,
              subjectName: current.programName,
              masteryPct: 0,
              lessonsCompleted: 0,
              lessonsTotal: 0,
              examAccuracyPct: null,
              priority: 'high' as const,
              reason: 'Core review',
            },
          ];

    // Weight weakest subjects more heavily across the 7-day window
    const weightedSlots: WeakTopicDto[] = [];
    for (const topic of prioritizedSubjects) {
      const weight =
        topic.priority === 'high' ? 3 : topic.priority === 'medium' ? 2 : 1;
      for (let i = 0; i < weight; i += 1) weightedSlots.push(topic);
    }

    const incompleteBySubject = new Map<string, string[]>();
    for (const lesson of overview.lessons) {
      if (!lesson.locked && !lesson.completed) {
        const list = incompleteBySubject.get(lesson.subjectCode) ?? [];
        list.push(lesson.title);
        incompleteBySubject.set(lesson.subjectCode, list);
      }
    }

    const itemsToInsert: Array<{
      userId: string;
      programId: string;
      subjectCode: string;
      title: string;
      itemType: string;
      scheduledDate: string;
      targetMinutes: number;
      isAutoGenerated: boolean;
    }> = [];

    for (let dayOffset = 0; dayOffset < 7; dayOffset += 1) {
      const scheduledDate = addDaysManila(todayStr, dayOffset);
      const topic = weightedSlots[dayOffset % weightedSlots.length];
      const nextLessons = incompleteBySubject.get(topic.subjectCode) ?? [];
      const lessonTitle = nextLessons.shift();

      if (dayOffset === 6) {
        itemsToInsert.push({
          userId,
          programId,
          subjectCode: topic.subjectCode,
          title: `Timed Mock / Practice Review (${topic.subjectCode})`,
          itemType: 'mock_exam',
          scheduledDate,
          targetMinutes: dailyMinutes,
          isAutoGenerated: true,
        });
      } else {
        const primaryMinutes = Math.max(30, Math.round(dailyMinutes * 0.65));
        const drillMinutes = Math.max(15, dailyMinutes - primaryMinutes);
        itemsToInsert.push({
          userId,
          programId,
          subjectCode: topic.subjectCode,
          title: lessonTitle
            ? `Study Lesson: ${lessonTitle}`
            : `Review ${topic.subjectName} Concepts`,
          itemType: 'lesson',
          scheduledDate,
          targetMinutes: primaryMinutes,
          isAutoGenerated: true,
        });
        itemsToInsert.push({
          userId,
          programId,
          subjectCode: topic.subjectCode,
          title: `${topic.subjectCode} Practice & Flashcards`,
          itemType: 'practice',
          scheduledDate,
          targetMinutes: drillMinutes,
          isAutoGenerated: true,
        });
      }
    }

    await db.transaction(async (tx) => {
      await tx
        .delete(studyPlanItems)
        .where(
          and(
            eq(studyPlanItems.userId, userId),
            eq(studyPlanItems.programId, programId),
            eq(studyPlanItems.isAutoGenerated, true),
            isNull(studyPlanItems.completedAt),
            gte(studyPlanItems.scheduledDate, todayStr),
          ),
        );
      if (itemsToInsert.length > 0) {
        await tx.insert(studyPlanItems).values(itemsToInsert);
      }
    });

    return this.getStudyPlanner(userId, programId);
  }

  async createPlanItem(
    userId: string,
    programId: string,
    dto: CreateStudyPlanItemDto,
  ): Promise<StudyPlanItemDto> {
    const [created] = await this.requireDb()
      .insert(studyPlanItems)
      .values({
        userId,
        programId,
        subjectCode: dto.subjectCode.trim(),
        title: dto.title.trim(),
        itemType: dto.itemType,
        scheduledDate: dto.scheduledDate,
        targetMinutes: dto.targetMinutes,
        isAutoGenerated: false,
      })
      .returning();

    return {
      id: created.id,
      subjectCode: created.subjectCode,
      title: created.title,
      itemType: created.itemType,
      scheduledDate: created.scheduledDate,
      targetMinutes: created.targetMinutes,
      completedAt: null,
      isAutoGenerated: created.isAutoGenerated,
    };
  }

  async togglePlanItem(
    userId: string,
    itemId: string,
  ): Promise<StudyPlanItemDto> {
    const db = this.requireDb();
    const [existing] = await db
      .select()
      .from(studyPlanItems)
      .where(
        and(eq(studyPlanItems.id, itemId), eq(studyPlanItems.userId, userId)),
      )
      .limit(1);
    if (!existing) throw new NotFoundException('Study plan item not found');

    const [updated] = await db
      .update(studyPlanItems)
      .set({ completedAt: existing.completedAt ? null : new Date() })
      .where(eq(studyPlanItems.id, itemId))
      .returning();

    return {
      id: updated.id,
      subjectCode: updated.subjectCode,
      title: updated.title,
      itemType: updated.itemType,
      scheduledDate: updated.scheduledDate,
      targetMinutes: updated.targetMinutes,
      completedAt: updated.completedAt
        ? updated.completedAt.toISOString()
        : null,
      isAutoGenerated: updated.isAutoGenerated,
    };
  }

  async deletePlanItem(userId: string, itemId: string): Promise<void> {
    const deleted = await this.requireDb()
      .delete(studyPlanItems)
      .where(
        and(eq(studyPlanItems.id, itemId), eq(studyPlanItems.userId, userId)),
      )
      .returning({ id: studyPlanItems.id });
    if (deleted.length === 0) {
      throw new NotFoundException('Study plan item not found');
    }
  }

  async logStudySession(
    userId: string,
    programId: string,
    dto: LogStudySessionDto,
  ): Promise<StudyPlannerDto> {
    const now = new Date();
    const startedAt = dto.startedAt
      ? new Date(dto.startedAt)
      : new Date(now.getTime() - dto.durationMinutes * 60_000);

    await this.requireDb().insert(studySessions).values({
      userId,
      programId,
      subjectCode: dto.subjectCode.trim(),
      activityType: dto.activityType,
      durationMinutes: dto.durationMinutes,
      notes: dto.notes?.trim() || null,
      startedAt,
      completedAt: now,
    });

    await this.learningService.checkInToday(userId);
    return this.getStudyPlanner(userId, programId, now);
  }
}
