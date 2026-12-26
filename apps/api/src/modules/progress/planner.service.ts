import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { and, asc, desc, eq, gte, inArray, isNull, lte } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../db/db.module.js';
import type { Database } from '../../db/index.js';
import {
  QueuesService,
  type StudyPlanRefreshPayload,
} from '../../infra/redis/queues.service.js';
import {
  studyPlanItems,
  studyPlannerSetups,
  studySessions,
  studySubjectTargets,
} from '../../db/schema.js';
import {
  LearningService,
  toManilaDateStr,
} from '../learning/learning.service.js';
import { PracticeAttemptService } from '../learning/practice-attempt.service.js';
import { UsersService } from '../users/users.service.js';
import type {
  CreateStudyPlanItemDto,
  LogStudySessionDto,
  PlannerActivityType,
  PlannerStudyMethod,
  PlannerStudyTechnique,
  StudyPlanItemDto,
  StudyPlanScheduleRangeQueryDto,
  StudyPlannerDto,
  TodayRecommendationItemDto,
  TodayRecommendationsDto,
  UpdateSubjectTargetDto,
  WeakTopicDto,
} from './planner.dto.js';
import { ProgressService } from './progress.service.js';

export interface TaskCompletionContext {
  submittedPracticeLessonIds?: ReadonlySet<string>;
  submittedPracticeTopicIds?: ReadonlySet<string>;
  reviewedFlashcardLessonIds?: ReadonlySet<string>;
  reviewedFlashcardSubjectCodes?: ReadonlySet<string>;
}

export function resolveTaskHref(
  task: { subjectCode: string; title: string; itemType: string },
  lessons: Array<{
    id: string;
    subjectId?: string;
    subjectCode: string;
    rootSubjectCode?: string;
    title: string;
    completed: boolean;
    locked: boolean;
    practiceAttemptsCount?: number;
  }>,
  completionContext?: TaskCompletionContext,
): { href: string; isCompletedLesson: boolean } {
  if (
    task.itemType === 'practice' &&
    task.title.startsWith('Topic Practice Problems: ')
  ) {
    const topicPracticeDone = Boolean(
      lessons.some(
        (l) =>
          (l.subjectCode === task.subjectCode ||
            l.rootSubjectCode === task.subjectCode) &&
          ((l.practiceAttemptsCount ?? 0) > 0 ||
            (l.subjectId &&
              completionContext?.submittedPracticeTopicIds?.has(l.subjectId)) ||
            completionContext?.submittedPracticeLessonIds?.has(l.id)),
      ),
    );
    return { href: '/practice', isCompletedLesson: topicPracticeDone };
  }
  if (
    task.itemType === 'flashcards' &&
    task.title.startsWith('Topic Flashcards: ')
  ) {
    const topicFlashcardsDone = Boolean(
      completionContext?.reviewedFlashcardSubjectCodes?.has(task.subjectCode),
    );
    return { href: '/flash-cards', isCompletedLesson: topicFlashcardsDone };
  }

  const prefix = 'Study Lesson: ';
  const explicitTitle = task.title.startsWith(prefix)
    ? task.title.slice(prefix.length).trim().toLowerCase()
    : null;

  const matchedByTitle = explicitTitle
    ? lessons.find((l) => l.title.trim().toLowerCase() === explicitTitle)
    : lessons.find(
        (l) =>
          (l.subjectCode === task.subjectCode ||
            l.rootSubjectCode === task.subjectCode) &&
          task.title.toLowerCase().includes(l.title.trim().toLowerCase()),
      );

  const firstIncompleteInSubject =
    lessons.find(
      (l) => l.subjectCode === task.subjectCode && !l.completed && !l.locked,
    ) ?? lessons.find((l) => l.subjectCode === task.subjectCode && !l.locked);

  const targetLesson = matchedByTitle ?? firstIncompleteInSubject ?? null;

  if (task.itemType === 'lesson') {
    const isCompletedLesson = Boolean(matchedByTitle?.completed);
    return {
      href: targetLesson
        ? `/modules?lessonId=${encodeURIComponent(targetLesson.id)}`
        : '/modules',
      isCompletedLesson,
    };
  }
  if (task.itemType === 'practice') {
    const isCompletedPractice = Boolean(
      matchedByTitle &&
        ((matchedByTitle.practiceAttemptsCount ?? 0) > 0 ||
          completionContext?.submittedPracticeLessonIds?.has(
            matchedByTitle.id,
          )),
    );
    return {
      href: targetLesson
        ? `/practice?lessonId=${encodeURIComponent(targetLesson.id)}`
        : '/practice',
      isCompletedLesson: isCompletedPractice,
    };
  }
  if (task.itemType === 'flashcards') {
    const isCompletedFlashcards = Boolean(
      matchedByTitle &&
        completionContext?.reviewedFlashcardLessonIds?.has(matchedByTitle.id),
    );
    return {
      href: targetLesson
        ? `/flash-cards?lessonId=${encodeURIComponent(targetLesson.id)}`
        : '/flash-cards',
      isCompletedLesson: isCompletedFlashcards,
    };
  }
  if (task.itemType === 'mock_exam') {
    return { href: '/mock-exams', isCompletedLesson: false };
  }
  return {
    href: targetLesson
      ? `/modules?lessonId=${encodeURIComponent(targetLesson.id)}`
      : '/modules',
    isCompletedLesson: false,
  };
}

export function buildTodayRecommendations(input: {
  todayDate: string;
  visibleScheduleThrough: string;
  plannerSetupCompleted: boolean;
  plannerDiagnosticCompleted: boolean;
  incompleteScheduleTasks: Array<{
    id: string;
    subjectCode: string;
    title: string;
    itemType: string;
    scheduledDate: string;
    targetMinutes: number;
    createdAt: Date;
    href?: string;
  }>;
  hasCompletedTaskToday: boolean;
}): TodayRecommendationsDto {
  const items: TodayRecommendationItemDto[] = [];

  if (!input.plannerSetupCompleted) {
    items.push({
      id: 'setup-planner',
      kind: 'planner_setup',
      title: 'Set up your Study Planner',
      subtitle:
        'Choose a study method and three Topics, then build a plan for lessons, practice, and flashcards.',
      href: '/planner',
      ctaLabel: 'Set up planner',
      subjectCode: null,
      scheduledDate: null,
      isOverdue: false,
    });
  }

  if (input.plannerSetupCompleted && !input.plannerDiagnosticCompleted) {
    items.push({
      id: 'complete-planner-diagnostic',
      kind: 'planner_diagnostic',
      title: 'Complete your planner diagnostic',
      subtitle:
        'Assess your selected Topics to prioritize practice, flashcards, and lessons in your schedule.',
      href: '/planner',
      ctaLabel: 'Open planner',
      subjectCode: null,
      scheduledDate: null,
      isOverdue: false,
    });
  }

  const orderedTasks = input.incompleteScheduleTasks
    .filter(
      (task) =>
        task.scheduledDate >= input.todayDate &&
        task.scheduledDate <= input.visibleScheduleThrough,
    )
    .sort(
      (a, b) =>
        a.scheduledDate.localeCompare(b.scheduledDate) ||
        a.createdAt.getTime() - b.createdAt.getTime(),
    );

  for (const task of orderedTasks) {
    const isOverdue = task.scheduledDate < input.todayDate;
    const isUpcoming = task.scheduledDate > input.todayDate;
    const subtitle = isOverdue
      ? `Overdue from ${task.scheduledDate} · ${task.targetMinutes} min`
      : isUpcoming
        ? `Scheduled for ${task.scheduledDate} · ${task.targetMinutes} min`
        : `Scheduled for today · ${task.targetMinutes} min`;
    items.push({
      id: `task-${task.id}`,
      kind: isOverdue ? 'overdue_task' : 'today_task',
      title: task.title,
      subtitle,
      href: task.href ?? '/modules',
      ctaLabel: isOverdue ? 'Catch up' : 'Open task',
      subjectCode: task.subjectCode,
      scheduledDate: task.scheduledDate,
      isOverdue,
    });
  }

  const status: 'ok' | 'all_done' | 'empty' =
    items.length > 0
      ? 'ok'
      : input.hasCompletedTaskToday
        ? 'all_done'
        : 'empty';

  return {
    status,
    todayDate: input.todayDate,
    plannerSetupCompleted: input.plannerSetupCompleted,
    plannerDiagnosticCompleted: input.plannerDiagnosticCompleted,
    items,
  };
}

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

export function getAverageLessonsPerDay(
  remainingLessons: number,
  daysUntilExam: number | null,
): number {
  if (remainingLessons <= 0) return 0;
  const planningDays = Math.max(1, daysUntilExam ?? 7);
  return Math.ceil(remainingLessons / planningDays);
}

export function getTopicPriority(
  masteryPct: number,
  diagnosticAccuracyPct: number | null,
): 'high' | 'medium' | 'low' {
  const score = diagnosticAccuracyPct ?? masteryPct;
  return score < 60 ? 'high' : score < 80 ? 'medium' : 'low';
}

type SubjectTreeNode = {
  id: string;
  code: string;
  children: SubjectTreeNode[];
};

type AdaptiveStudyActivity = {
  subjectCode: string;
  title: string;
  itemType: PlannerActivityType;
  targetMinutes: number;
};

export function buildAdaptiveStudyActivities(input: {
  topics: SubjectTreeNode[];
  lessons: Array<{
    id: string;
    subjectId: string;
    subjectCode: string;
    title: string;
    estimatedMinutes: number;
    locked: boolean;
    completed: boolean;
    practicePerfected: boolean;
  }>;
  practiceQuestions: Array<{
    subjectId: string;
    subjectCode: string;
    sourceLessonId: string | null;
  }>;
  flashcards: Array<{
    subjectId: string;
    subjectCode: string;
    sourceLessonId: string | null;
  }>;
  prioritizedSubjectCodes: string[];
  diagnosticTopicCodes: Set<string>;
  studyMethod?: PlannerStudyMethod;
  studyTechnique?: PlannerStudyTechnique;
  pomodoroFocusMinutes?: number;
}): AdaptiveStudyActivity[] {
  const rootCodeBySubjectId = mapSubjectToRootTopicCode(input.topics);
  const priorityBySubject = new Map(
    input.prioritizedSubjectCodes.map((code, index) => [code, index]),
  );
  const isPomodoro = input.studyTechnique === 'pomodoro';
  const focusMinutes = Math.min(
    90,
    Math.max(5, Math.round(input.pomodoroFocusMinutes ?? 25)),
  );
  const computeLessonMinutes = (estimatedMinutes: number) => {
    const base = Math.max(10, estimatedMinutes);
    if (!isPomodoro) return base;
    const cycles = Math.max(1, Math.round(base / focusMinutes));
    return cycles * focusMinutes;
  };
  const activities: AdaptiveStudyActivity[] = [];

  for (const lesson of input.lessons) {
    if (lesson.locked) continue;
    const subjectCode =
      rootCodeBySubjectId.get(lesson.subjectId) ?? lesson.subjectCode;
    if (
      input.diagnosticTopicCodes.size > 0 &&
      !input.diagnosticTopicCodes.has(subjectCode)
    ) {
      continue;
    }

    if (!lesson.completed) {
      activities.push({
        subjectCode,
        title: `Study Lesson: ${lesson.title}`,
        itemType: 'lesson',
        targetMinutes: computeLessonMinutes(lesson.estimatedMinutes),
      });
    }
    if (
      !lesson.practicePerfected &&
      input.practiceQuestions.some(
        (question) => question.sourceLessonId === lesson.id,
      )
    ) {
      activities.push({
        subjectCode,
        title: `Practice Problems: ${lesson.title}`,
        itemType: 'practice',
        targetMinutes: 20,
      });
    }
    if (input.flashcards.some((card) => card.sourceLessonId === lesson.id)) {
      activities.push({
        subjectCode,
        title: `Flashcards: ${lesson.title}`,
        itemType: 'flashcards',
        targetMinutes: 15,
      });
    }
  }

  for (const root of input.topics) {
    const subjectCode = root.code;
    if (
      input.diagnosticTopicCodes.size > 0 &&
      !input.diagnosticTopicCodes.has(subjectCode)
    ) {
      continue;
    }
    const hasUnlinkedQuestions = input.practiceQuestions.some(
      (question) =>
        question.sourceLessonId === null &&
        (rootCodeBySubjectId.get(question.subjectId) ??
          question.subjectCode) === subjectCode,
    );
    const hasUnlinkedCards = input.flashcards.some(
      (card) =>
        card.sourceLessonId === null &&
        (rootCodeBySubjectId.get(card.subjectId) ?? card.subjectCode) ===
          subjectCode,
    );
    if (hasUnlinkedQuestions) {
      activities.push({
        subjectCode,
        title: `Topic Practice Problems: ${subjectCode}`,
        itemType: 'practice',
        targetMinutes: 20,
      });
    }
    if (hasUnlinkedCards) {
      activities.push({
        subjectCode,
        title: `Topic Flashcards: ${subjectCode}`,
        itemType: 'flashcards',
        targetMinutes: 15,
      });
    }
  }

  const sortedByTopic = [...activities].sort(
    (a, b) =>
      (priorityBySubject.get(a.subjectCode) ?? Number.MAX_SAFE_INTEGER) -
      (priorityBySubject.get(b.subjectCode) ?? Number.MAX_SAFE_INTEGER),
  );

  // "Adobo" method: finish all lessons/activities in one topic before moving to the next
  if (input.studyMethod === 'adobo') {
    return sortedByTopic;
  }

  // "Chop suey" method: after one lesson (with its paired activities) from a topic,
  // move to the next parent topic at the same level and cycle until all are done.
  const unitsBySubject = new Map<string, AdaptiveStudyActivity[][]>();
  const subjectOrder: string[] = [];

  for (const act of sortedByTopic) {
    let units = unitsBySubject.get(act.subjectCode);
    if (!units) {
      units = [];
      unitsBySubject.set(act.subjectCode, units);
      subjectOrder.push(act.subjectCode);
    }
    if (act.itemType === 'lesson' || units.length === 0) {
      units.push([act]);
    } else {
      units[units.length - 1].push(act);
    }
  }

  const interleaved: AdaptiveStudyActivity[] = [];
  let round = 0;
  let remaining = true;
  while (remaining) {
    remaining = false;
    for (const code of subjectOrder) {
      const unit = unitsBySubject.get(code)?.[round];
      if (unit) {
        interleaved.push(...unit);
        remaining = true;
      }
    }
    round += 1;
  }

  return interleaved;
}

function mapSubjectToRootTopicCode(
  topics: SubjectTreeNode[],
): Map<string, string> {
  const rootCodeBySubjectId = new Map<string, string>();
  const visit = (topic: SubjectTreeNode, rootCode: string) => {
    rootCodeBySubjectId.set(topic.id, rootCode);
    for (const child of topic.children) {
      visit(child, rootCode);
    }
  };
  for (const root of topics) visit(root, root.code);
  return rootCodeBySubjectId;
}

@Injectable()
export class PlannerService implements OnModuleInit {
  private readonly logger = new Logger(PlannerService.name);

  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database | null,
    private readonly progressService: ProgressService,
    private readonly learningService: LearningService,
    private readonly usersService: UsersService,
    private readonly practiceAttemptService: PracticeAttemptService,
    @Optional() private readonly queuesService?: QueuesService,
  ) {}

  onModuleInit(): void {
    this.queuesService?.registerStudyPlanRefreshHandler((payload) =>
      this.refreshConfiguredSchedules(payload),
    );
  }

  async refreshConfiguredSchedules(
    payload: StudyPlanRefreshPayload = {},
  ): Promise<void> {
    const schedules = await this.requireDb()
      .select({
        userId: studyPlannerSetups.userId,
        programId: studyPlannerSetups.programId,
        dailyMinutes: studyPlannerSetups.dailyMinutes,
        studyMethod: studyPlannerSetups.studyMethod,
        studyTechnique: studyPlannerSetups.studyTechnique,
        pomodoroFocusMinutes: studyPlannerSetups.pomodoroFocusMinutes,
      })
      .from(studyPlannerSetups)
      .where(
        and(
          payload.userId
            ? eq(studyPlannerSetups.userId, payload.userId)
            : undefined,
          payload.programId
            ? eq(studyPlannerSetups.programId, payload.programId)
            : undefined,
        ),
      );

    const failures: string[] = [];
    for (const schedule of schedules) {
      try {
        await this.generateAdaptiveSchedule(
          schedule.userId,
          schedule.programId,
          schedule.dailyMinutes,
          schedule.studyMethod === 'adobo' ? 'adobo' : 'chop_suey',
          schedule.studyTechnique === 'normal' ? 'normal' : 'pomodoro',
          schedule.pomodoroFocusMinutes,
        );
      } catch (error) {
        failures.push(`${schedule.userId}/${schedule.programId}`);
        this.logger.error(
          `Unable to refresh study plan for ${schedule.userId}/${schedule.programId}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }

    if (failures.length > 0) {
      throw new Error(
        `Failed to refresh ${failures.length} configured study plan(s)`,
      );
    }
  }

  private requireDb(): Database {
    if (!this.db) {
      throw new ServiceUnavailableException('Database is not configured');
    }
    return this.db;
  }

  private async buildTaskCompletionInput(
    userId: string,
    programId: string,
    overview: Awaited<ReturnType<LearningService['getProgramOverview']>>,
  ): Promise<{
    lessonsWithRootCode: Array<{
      id: string;
      subjectId: string;
      subjectCode: string;
      rootSubjectCode?: string;
      title: string;
      completed: boolean;
      locked: boolean;
      practiceAttemptsCount: number;
    }>;
    completionContext: TaskCompletionContext;
  }> {
    const rootCodeBySubjectId = mapSubjectToRootTopicCode(overview.topics);
    const lessonsWithRootCode = overview.lessons.map((lesson) => ({
      id: lesson.id,
      subjectId: lesson.subjectId,
      subjectCode: lesson.subjectCode,
      rootSubjectCode: rootCodeBySubjectId.get(lesson.subjectId),
      title: lesson.title,
      completed: lesson.completed,
      locked: lesson.locked,
      practiceAttemptsCount: lesson.practiceAttemptsCount,
    }));

    const submittedSources =
      typeof this.practiceAttemptService?.getSubmittedPracticeSources ===
      'function'
        ? await this.practiceAttemptService.getSubmittedPracticeSources(
            userId,
            programId,
          )
        : { lessonIds: new Set<string>(), topicIds: new Set<string>() };

    const reviewedFlashcardLessonIds = new Set<string>();
    const reviewedFlashcardSubjectCodes = new Set<string>();
    for (const card of overview.flashcards ?? []) {
      if (card.lastRating !== null) {
        if (card.sourceLessonId) {
          reviewedFlashcardLessonIds.add(card.sourceLessonId);
        }
        reviewedFlashcardSubjectCodes.add(card.subjectCode);
        const rootCode = rootCodeBySubjectId.get(card.subjectId);
        if (rootCode) {
          reviewedFlashcardSubjectCodes.add(rootCode);
        }
      }
    }

    return {
      lessonsWithRootCode,
      completionContext: {
        submittedPracticeLessonIds: submittedSources.lessonIds,
        submittedPracticeTopicIds: submittedSources.topicIds,
        reviewedFlashcardLessonIds,
        reviewedFlashcardSubjectCodes,
      },
    };
  }

  private async syncCompletedLessonPlanItems(
    userId: string,
    programId: string,
    rows: Array<typeof studyPlanItems.$inferSelect>,
    now = new Date(),
  ): Promise<Map<string, Date>> {
    const completedOverrides = new Map<string, Date>();
    if (
      rows.length === 0 ||
      typeof this.learningService?.getProgramOverview !== 'function'
    ) {
      return completedOverrides;
    }

    const pendingRows = rows.filter(
      (row) =>
        row.completedAt === null &&
        row.completionOverride !== 'incomplete' &&
        (row.itemType === 'lesson' ||
          row.itemType === 'practice' ||
          row.itemType === 'flashcards'),
    );
    if (pendingRows.length === 0) {
      return completedOverrides;
    }

    const overview = await this.learningService.getProgramOverview(
      userId,
      programId,
    );
    const { lessonsWithRootCode, completionContext } =
      await this.buildTaskCompletionInput(userId, programId, overview);

    const newlyCompletedIds: string[] = [];
    for (const row of pendingRows) {
      if (
        resolveTaskHref(row, lessonsWithRootCode, completionContext)
          .isCompletedLesson
      ) {
        newlyCompletedIds.push(row.id);
        completedOverrides.set(row.id, now);
      }
    }

    if (newlyCompletedIds.length > 0 && typeof this.db?.update === 'function') {
      await this.db
        .update(studyPlanItems)
        .set({ completedAt: now, completionOverride: 'complete' })
        .where(
          and(
            eq(studyPlanItems.userId, userId),
            eq(studyPlanItems.programId, programId),
            inArray(studyPlanItems.id, newlyCompletedIds),
          ),
        );
    }

    return completedOverrides;
  }

  async getStudyPlanSchedule(
    userId: string,
    programId: string,
    range: StudyPlanScheduleRangeQueryDto,
  ): Promise<StudyPlanItemDto[]> {
    if (range.startDate > range.endDate) {
      throw new BadRequestException(
        'Schedule start date must be on or before the end date',
      );
    }
    if (diffDays(range.startDate, range.endDate) > 41) {
      throw new BadRequestException(
        'Schedule date range must not exceed 42 days',
      );
    }

    const db = this.requireDb();
    await this.progressService.getProgramProgress(userId, programId);

    const rows = await db
      .select()
      .from(studyPlanItems)
      .where(
        and(
          eq(studyPlanItems.userId, userId),
          eq(studyPlanItems.programId, programId),
          gte(studyPlanItems.scheduledDate, range.startDate),
          lte(studyPlanItems.scheduledDate, range.endDate),
        ),
      )
      .orderBy(
        asc(studyPlanItems.scheduledDate),
        asc(studyPlanItems.createdAt),
      );

    const now = new Date();
    const completedOverrides = await this.syncCompletedLessonPlanItems(
      userId,
      programId,
      rows,
      now,
    );

    return rows.map((row) => {
      const effectiveCompletedAt =
        row.completionOverride === 'incomplete'
          ? null
          : (row.completedAt ?? completedOverrides.get(row.id) ?? null);
      return {
        id: row.id,
        subjectCode: row.subjectCode,
        title: row.title,
        itemType: row.itemType,
        scheduledDate: row.scheduledDate,
        targetMinutes: row.targetMinutes,
        completedAt: effectiveCompletedAt
          ? effectiveCompletedAt.toISOString()
          : null,
        isAutoGenerated: row.isAutoGenerated,
      };
    });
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
      setupRows,
      overdueRows,
      anyPlanRows,
      diagnosticPerformance,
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
        .orderBy(
          asc(studyPlanItems.scheduledDate),
          asc(studyPlanItems.createdAt),
        ),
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
      db
        .select()
        .from(studyPlannerSetups)
        .where(
          and(
            eq(studyPlannerSetups.userId, userId),
            eq(studyPlannerSetups.programId, programId),
          ),
        )
        .limit(1),
      db
        .select({
          id: studyPlanItems.id,
          scheduledDate: studyPlanItems.scheduledDate,
        })
        .from(studyPlanItems)
        .where(
          and(
            eq(studyPlanItems.userId, userId),
            eq(studyPlanItems.programId, programId),
            isNull(studyPlanItems.completedAt),
            lte(studyPlanItems.scheduledDate, todayStr),
          ),
        ),
      db
        .select({ id: studyPlanItems.id })
        .from(studyPlanItems)
        .where(
          and(
            eq(studyPlanItems.userId, userId),
            eq(studyPlanItems.programId, programId),
          ),
        )
        .limit(1),
      this.practiceAttemptService.getLatestDiagnosticPerformance(
        userId,
        programId,
      ),
    ]);

    const setupRow = setupRows[0] ?? null;
    const setupCompleted =
      Boolean(setupRow) || anyPlanRows.length > 0 || targetRows.length > 0;
    const overdueCount = overdueRows.filter(
      (r) => r.scheduledDate < todayStr,
    ).length;

    const boardExamDate = user?.targetExamDate ?? season?.boardExamDate ?? null;
    const daysUntilExam = boardExamDate
      ? diffDays(todayStr, boardExamDate)
      : null;

    const targetMap = new Map(targetRows.map((row) => [row.subjectCode, row]));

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

    const diagnosticByTopic = new Map(
      (diagnosticPerformance?.topics ?? []).map((topic) => [
        topic.subjectCode,
        topic,
      ]),
    );
    const weakTopics: WeakTopicDto[] = progress.subjects
      .map((sub) => {
        const diagnostic = diagnosticByTopic.get(sub.subjectCode);
        const priority = getTopicPriority(
          sub.masteryPct,
          diagnostic?.accuracyPct ?? null,
        );
        const reason = diagnostic
          ? `Diagnostic accuracy ${diagnostic.accuracyPct}% across ${diagnostic.total} questions.`
          : sub.lessonsCompleted === 0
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
          examAccuracyPct: diagnostic?.accuracyPct ?? progress.averageExamPct,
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
      setupCompleted,
      setupCompletedAt: setupRow
        ? setupRow.setupCompletedAt.toISOString()
        : null,
      savedDailyMinutes: setupRow?.dailyMinutes ?? null,
      studyMethod:
        setupRow?.studyMethod === 'adobo' ? 'adobo' : 'chop_suey',
      studyTechnique:
        setupRow?.studyTechnique === 'normal' ? 'normal' : 'pomodoro',
      pomodoroFocusMinutes: setupRow?.pomodoroFocusMinutes ?? 25,
      pomodoroShortBreakMinutes: setupRow?.pomodoroShortBreakMinutes ?? 5,
      pomodoroLongBreakMinutes: setupRow?.pomodoroLongBreakMinutes ?? 15,
      pomodoroCyclesBeforeLongBreak:
        setupRow?.pomodoroCyclesBeforeLongBreak ?? 4,
      overdueCount,
    };
  }

  /**
   * Saves the dailyMinutes, studyMethod, studyTechnique, and Pomodoro settings
   * and replaces the user's plan with activities generated from them.
   */
  async completeSetup(
    userId: string,
    programId: string,
    dailyMinutes = 90,
    studyMethod: PlannerStudyMethod = 'chop_suey',
    studyTechnique: PlannerStudyTechnique = 'pomodoro',
    pomodoro?: {
      focusMinutes?: number;
      shortBreakMinutes?: number;
      longBreakMinutes?: number;
      cyclesBeforeLongBreak?: number;
    },
  ): Promise<StudyPlannerDto> {
    const safeMinutes = Math.min(600, Math.max(30, Math.round(dailyMinutes)));
    const safeFocus = Math.min(
      90,
      Math.max(5, Math.round(pomodoro?.focusMinutes ?? 25)),
    );
    const safeShort = Math.min(
      30,
      Math.max(1, Math.round(pomodoro?.shortBreakMinutes ?? 5)),
    );
    const safeLong = Math.min(
      60,
      Math.max(5, Math.round(pomodoro?.longBreakMinutes ?? 15)),
    );
    const safeCycles = Math.min(
      10,
      Math.max(2, Math.round(pomodoro?.cyclesBeforeLongBreak ?? 4)),
    );
    const db = this.requireDb();
    const now = new Date();
    await db
      .insert(studyPlannerSetups)
      .values({
        userId,
        programId,
        dailyMinutes: safeMinutes,
        studyMethod,
        studyTechnique,
        pomodoroFocusMinutes: safeFocus,
        pomodoroShortBreakMinutes: safeShort,
        pomodoroLongBreakMinutes: safeLong,
        pomodoroCyclesBeforeLongBreak: safeCycles,
        setupCompletedAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [studyPlannerSetups.userId, studyPlannerSetups.programId],
        set: {
          dailyMinutes: safeMinutes,
          studyMethod,
          studyTechnique,
          pomodoroFocusMinutes: safeFocus,
          pomodoroShortBreakMinutes: safeShort,
          pomodoroLongBreakMinutes: safeLong,
          pomodoroCyclesBeforeLongBreak: safeCycles,
          setupCompletedAt: now,
          updatedAt: now,
        },
      });
    return this.generateAdaptiveSchedule(
      userId,
      programId,
      safeMinutes,
      studyMethod,
      studyTechnique,
      safeFocus,
    );
  }

  /**
   * Planner-driven recommendations mirror the schedule visible for the current week.
   */
  async getTodayRecommendations(
    userId: string,
    programId: string,
    now = new Date(),
  ): Promise<TodayRecommendationsDto> {
    const db = this.requireDb();
    const todayDate = toManilaDateStr(now);
    const visibleScheduleThrough = addDaysManila(todayDate, 6);

    const [
      setupRows,
      anyPlanRows,
      anyTargetRows,
      planRows,
      diagnostic,
      overview,
    ] = await Promise.all([
      db
        .select({ id: studyPlannerSetups.id })
        .from(studyPlannerSetups)
        .where(
          and(
            eq(studyPlannerSetups.userId, userId),
            eq(studyPlannerSetups.programId, programId),
          ),
        )
        .limit(1),
      db
        .select({ id: studyPlanItems.id })
        .from(studyPlanItems)
        .where(
          and(
            eq(studyPlanItems.userId, userId),
            eq(studyPlanItems.programId, programId),
          ),
        )
        .limit(1),
      db
        .select({ id: studySubjectTargets.id })
        .from(studySubjectTargets)
        .where(
          and(
            eq(studySubjectTargets.userId, userId),
            eq(studySubjectTargets.programId, programId),
          ),
        )
        .limit(1),
      db
        .select({
          id: studyPlanItems.id,
          subjectCode: studyPlanItems.subjectCode,
          title: studyPlanItems.title,
          itemType: studyPlanItems.itemType,
          scheduledDate: studyPlanItems.scheduledDate,
          targetMinutes: studyPlanItems.targetMinutes,
          completedAt: studyPlanItems.completedAt,
          completionOverride: studyPlanItems.completionOverride,
          createdAt: studyPlanItems.createdAt,
        })
        .from(studyPlanItems)
        .where(
          and(
            eq(studyPlanItems.userId, userId),
            eq(studyPlanItems.programId, programId),
            gte(studyPlanItems.scheduledDate, todayDate),
          ),
        )
        .orderBy(
          asc(studyPlanItems.scheduledDate),
          asc(studyPlanItems.createdAt),
        )
        .limit(50),
      this.practiceAttemptService.getLatestDiagnosticPerformance(
        userId,
        programId,
      ),
      this.learningService.getProgramOverview(userId, programId),
    ]);

    const plannerSetupCompleted =
      setupRows.length > 0 ||
      anyPlanRows.length > 0 ||
      anyTargetRows.length > 0;
    const { lessonsWithRootCode, completionContext } =
      await this.buildTaskCompletionInput(userId, programId, overview);

    const incompleteTasks = planRows
      .filter((r) => r.completedAt === null)
      .map((r) => {
        const resolved = resolveTaskHref(
          r,
          lessonsWithRootCode,
          completionContext,
        );
        return {
          ...r,
          href: resolved.href,
          isCompletedLesson:
            r.completionOverride === 'incomplete'
              ? false
              : resolved.isCompletedLesson,
        };
      })
      .filter((r) => !r.isCompletedLesson);
    const hasCompletedTaskToday = planRows.some(
      (r) => r.scheduledDate === todayDate && r.completedAt !== null,
    );

    const effectiveScheduleThrough =
      incompleteTasks.length > 0 &&
      incompleteTasks[Math.min(4, incompleteTasks.length - 1)].scheduledDate >
        visibleScheduleThrough
        ? incompleteTasks[Math.min(4, incompleteTasks.length - 1)]
            .scheduledDate
        : visibleScheduleThrough;

    const result = buildTodayRecommendations({
      todayDate,
      visibleScheduleThrough: effectiveScheduleThrough,
      plannerSetupCompleted,
      plannerDiagnosticCompleted: diagnostic !== null,
      incompleteScheduleTasks: incompleteTasks,
      hasCompletedTaskToday,
    });
    return {
      ...result,
      items: result.items.slice(0, 5),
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
    studyMethod?: PlannerStudyMethod,
    studyTechnique?: PlannerStudyTechnique,
    pomodoroFocusMinutes?: number,
  ): Promise<StudyPlannerDto> {
    const db = this.requireDb();
    const todayStr = toManilaDateStr();
    const current = await this.getStudyPlanner(userId, programId);
    const effectiveMethod: PlannerStudyMethod =
      studyMethod ?? current.studyMethod ?? 'chop_suey';
    const effectiveTechnique: PlannerStudyTechnique =
      studyTechnique ?? current.studyTechnique ?? 'pomodoro';
    const effectiveFocusMinutes =
      pomodoroFocusMinutes ?? current.pomodoroFocusMinutes ?? 25;
    const overview = await this.learningService.getProgramOverview(
      userId,
      programId,
    );
    const diagnostic =
      await this.practiceAttemptService.getLatestDiagnosticPerformance(
        userId,
        programId,
      );
    const diagnosticTopicCodes = new Set(
      diagnostic?.topics.map((topic) => topic.subjectCode) ?? [],
    );

    const prioritizedSubjects =
      current.weakTopics.filter(
        (topic) =>
          diagnosticTopicCodes.size === 0 ||
          diagnosticTopicCodes.has(topic.subjectCode),
      ).length > 0
        ? current.weakTopics
            .filter(
              (topic) =>
                diagnosticTopicCodes.size === 0 ||
                diagnosticTopicCodes.has(topic.subjectCode),
            )
            .sort(
              (a, b) =>
                (a.examAccuracyPct ?? a.masteryPct) -
                (b.examAccuracyPct ?? b.masteryPct),
            )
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

    const activities = buildAdaptiveStudyActivities({
      topics: overview.topics,
      lessons: overview.lessons,
      practiceQuestions: overview.practiceQuestions,
      flashcards: overview.flashcards,
      prioritizedSubjectCodes: prioritizedSubjects.map(
        (topic) => topic.subjectCode,
      ),
      diagnosticTopicCodes,
      studyMethod: effectiveMethod,
      studyTechnique: effectiveTechnique,
      pomodoroFocusMinutes: effectiveFocusMinutes,
    });
    const planningDays = Math.max(1, current.daysUntilExam ?? 7);
    const getActivityDayOffset = (index: number) =>
      Math.min(
        planningDays - 1,
        Math.floor((index * planningDays) / Math.max(1, activities.length)),
      );
    const dailyActivityMinutes = new Map<number, number>();
    activities.forEach((activity, index) => {
      const dayOffset = getActivityDayOffset(index);
      dailyActivityMinutes.set(
        dayOffset,
        (dailyActivityMinutes.get(dayOffset) ?? 0) + activity.targetMinutes,
      );
    });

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

    activities.forEach((activity, index) => {
      const dayOffset = getActivityDayOffset(index);
      itemsToInsert.push({
        userId,
        programId,
        subjectCode: activity.subjectCode,
        title: activity.title,
        itemType: activity.itemType,
        scheduledDate: addDaysManila(todayStr, dayOffset),
        targetMinutes: Math.max(
          10,
          Math.round(
            (dailyMinutes * activity.targetMinutes) /
              (dailyActivityMinutes.get(dayOffset) ?? activity.targetMinutes),
          ),
        ),
        isAutoGenerated: true,
      });
    });

    await db.transaction(async (tx) => {
      await tx
        .delete(studyPlanItems)
        .where(
          and(
            eq(studyPlanItems.userId, userId),
            eq(studyPlanItems.programId, programId),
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

    const shouldBeComplete = !existing.completedAt;
    const [updated] = await db
      .update(studyPlanItems)
      .set({
        completedAt: shouldBeComplete ? new Date() : null,
        completionOverride: shouldBeComplete ? 'complete' : 'incomplete',
      })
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

    await this.requireDb()
      .insert(studySessions)
      .values({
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
