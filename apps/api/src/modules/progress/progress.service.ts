import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../db/db.module.js';
import type { Database } from '../../db/index.js';
import { programExamSeasons, programXpRewards } from '../../db/schema.js';
import {
  buildRootProjectionIndex,
  flattenTopicTreeNodes,
  resolveRootTopic,
} from '../courses/root-projection.js';
import { CoursesService } from '../courses/courses.service.js';
import {
  DEFAULT_EXAM_XP_AWARD,
  EXAM_XP_PER_CORRECT_ANSWER,
} from '../examinations/examinations.constants.js';
import { ExaminationsService } from '../examinations/examinations.service.js';
import { LearningService } from '../learning/learning.service.js';
import { UsersService } from '../users/users.service.js';
import type {
  XpRewardsDto,
  SeasonXpDto,
  ExamScoreTrendDto,
  LeaderboardEntryDto,
  LeaderboardSeasonDto,
  ProgramLeaderboardsDto,
  ProgramProgressDto,
  SubjectProgressDto,
} from './progress.dto.js';

const defaultRewards = {
  lesson: 20,
  flashcard: 5,
  checkin: 15,
  perCorrect: EXAM_XP_PER_CORRECT_ANSWER,
  questionOfDay: 5,
};

function activityXp(
  rewards: XpRewardsDto,
  mastered: number,
  completedOnly: number,
  cards: number,
  days: number,
  questionOfDayCount: number,
) {
  return (
    (mastered + completedOnly / 2) * rewards.lesson +
    cards * rewards.flashcard +
    days * rewards.checkin +
    questionOfDayCount * rewards.questionOfDay
  );
}

const LEADERBOARD_LIMIT = 50;

export function getRootTopicCodes(topicTree: Array<{ code: string }>): string[] {
  return Array.from(new Set(topicTree.map(({ code }) => code)));
}

type RankCandidate = {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  value: number;
};

export function computeSeasonReadiness(input: {
  lessonsCompleted: number;
  lessonsTotal: number;
  flashcardsReviewed: number;
  flashcardsTotal: number;
  averageExamPct: number | null;
}): number {
  const lessonRatio =
    input.lessonsTotal > 0 ? input.lessonsCompleted / input.lessonsTotal : 0;
  const cardRatio =
    input.flashcardsTotal > 0
      ? input.flashcardsReviewed / input.flashcardsTotal
      : 0;
  return input.averageExamPct !== null
    ? Math.round(
        (lessonRatio * 0.4 +
          cardRatio * 0.25 +
          (input.averageExamPct / 100) * 0.35) *
          100,
      )
    : Math.round((lessonRatio * 0.6 + cardRatio * 0.4) * 100);
}

export function rankLeaderboard(
  candidates: RankCandidate[],
  currentUserId: string,
  limit = LEADERBOARD_LIMIT,
): LeaderboardEntryDto[] {
  const sorted = [...candidates].sort(
    (left, right) =>
      right.value - left.value ||
      left.displayName.localeCompare(right.displayName) ||
      left.userId.localeCompare(right.userId),
  );
  let rank = 0;
  let previousValue: number | undefined;
  const ranked = sorted.map((candidate) => {
    if (previousValue === undefined || candidate.value !== previousValue) {
      rank += 1;
      previousValue = candidate.value;
    }
    return {
      rank,
      displayName: candidate.displayName,
      avatarUrl: candidate.avatarUrl,
      value: candidate.value,
      isCurrentUser: candidate.userId === currentUserId,
    };
  });

  const visible = ranked.slice(0, limit);
  const currentUser = ranked.find((entry) => entry.isCurrentUser);
  if (currentUser && !visible.some((entry) => entry.isCurrentUser)) {
    visible.push(currentUser);
  }
  return visible;
}

export function computeProgramProgress(input: {
  program: {
    id: string;
    code: string;
    name: string;
    subjects: Array<{ code: string; name: string }>;
  };
  streak: { streakCount: number; checkedInToday: boolean };
  lessons: Array<{ subjectCode: string; completed: boolean }>;
  flashcards: Array<{ subjectCode: string; lastRating: string | null }>;
  attempts: Array<{
    id: string;
    examId: string;
    examTitle: string;
    status: string;
    score: number | null;
    totalItems: number;
    submittedAt: string | null;
  }>;
}): ProgramProgressDto {
  const subjects: SubjectProgressDto[] = input.program.subjects.map((sub) => {
    const subLessons = input.lessons.filter((l) => l.subjectCode === sub.code);
    const subCards = input.flashcards.filter((f) => f.subjectCode === sub.code);
    const lessonsCompleted = subLessons.filter((l) => l.completed).length;
    const flashcardsReviewed = subCards.filter((f) => f.lastRating !== null).length;

    const totalItems = subLessons.length + subCards.length;
    const doneItems = lessonsCompleted + flashcardsReviewed;
    const masteryPct =
      totalItems > 0 ? Math.round((doneItems / totalItems) * 100) : 0;

    return {
      subjectCode: sub.code,
      subjectName: sub.name,
      lessonsCompleted,
      lessonsTotal: subLessons.length,
      flashcardsReviewed,
      flashcardsTotal: subCards.length,
      masteryPct,
    };
  });

  const lessonsCompleted = input.lessons.filter((l) => l.completed).length;
  const lessonsTotal = input.lessons.length;
  const flashcardsReviewed = input.flashcards.filter(
    (f) => f.lastRating !== null,
  ).length;
  const flashcardsTotal = input.flashcards.length;

  const completedAttempts = input.attempts.filter(
    (a) => a.status !== 'in_progress' && a.score !== null && a.totalItems > 0,
  );

  const recentExams: ExamScoreTrendDto[] = completedAttempts
    .slice(0, 10)
    .map((a) => ({
      attemptId: a.id,
      examId: a.examId,
      examTitle: a.examTitle,
      status: a.status,
      score: a.score,
      totalItems: a.totalItems,
      accuracyPct: Math.round(((a.score ?? 0) / a.totalItems) * 100),
      submittedAt: a.submittedAt,
    }));

  const averageExamPct =
    recentExams.length > 0
      ? Math.round(
          recentExams.reduce((sum, e) => sum + e.accuracyPct, 0) /
            recentExams.length,
        )
      : null;

  const lessonRatio = lessonsTotal > 0 ? lessonsCompleted / lessonsTotal : 0;
  const cardRatio =
    flashcardsTotal > 0 ? flashcardsReviewed / flashcardsTotal : 0;

  const overallReadinessPct =
    averageExamPct !== null
      ? Math.round(
          (lessonRatio * 0.4 + cardRatio * 0.25 + (averageExamPct / 100) * 0.35) *
            100,
        )
      : Math.round((lessonRatio * 0.6 + cardRatio * 0.4) * 100);

  return {
    programId: input.program.id,
    programCode: input.program.code,
    programName: input.program.name,
    streakCount: input.streak.streakCount,
    checkedInToday: input.streak.checkedInToday,
    lessonsCompleted,
    lessonsTotal,
    flashcardsReviewed,
    flashcardsTotal,
    examsCompleted: completedAttempts.length,
    averageExamPct,
    overallReadinessPct,
    subjects,
    recentExams,
  };
}

const FAIR_PLAY_RULES = [
  'Only submitted Mock Board and Evaluation exam attempts count toward exam rankings.',
  'Multi-question exam attempts submitted in under 10 seconds are excluded by anti-cheating checks.',
  'Exam XP is deduplicated per exam (best score counts) so repeating the same exam cannot farm XP.',
  'Question of the Day XP is awarded only for a correct first answer each day.',
  'All XP, scores, and readiness metrics are computed server-side from verified database records.',
];

function computeCompetitionWindowStart(
  period: 'season' | 'weekly' | 'monthly',
  seasonStartsAt: Date,
  now = new Date(),
): Date {
  if (period === 'season') return seasonStartsAt;
  const manilaMs = now.getTime() + 8 * 60 * 60 * 1000;
  const manilaDate = new Date(manilaMs);
  if (period === 'monthly') {
    return new Date(
      Date.UTC(manilaDate.getUTCFullYear(), manilaDate.getUTCMonth(), 1) -
        8 * 60 * 60 * 1000,
    );
  }
  return new Date(
    Date.UTC(
      manilaDate.getUTCFullYear(),
      manilaDate.getUTCMonth(),
      manilaDate.getUTCDate() - 6,
    ) -
      8 * 60 * 60 * 1000,
  );
}

@Injectable()
export class ProgressService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database | null,
    private readonly coursesService: CoursesService,
    private readonly learningService: LearningService,
    private readonly examinationsService: ExaminationsService,
    private readonly usersService: UsersService,
  ) {}

  private requireDb(): Database {
    if (!this.db) {
      throw new ServiceUnavailableException('Database is not configured');
    }
    return this.db;
  }

  private async requireActiveProgram(
    programId: string,
  ): Promise<{ id: string; code: string; name: string }> {
    const program = await this.coursesService.findActiveProgram(programId);
    if (!program) throw new NotFoundException('Program not found');
    return program;
  }

  private async findCurrentSeason(programId: string) {
    const [season] = await this.requireDb()
      .select({
        id: programExamSeasons.id,
        boardExamDate: programExamSeasons.boardExamDate,
        startsAt: programExamSeasons.startsAt,
        endsAt: programExamSeasons.endsAt,
      })
      .from(programExamSeasons)
      .where(
        and(
          eq(programExamSeasons.programId, programId),
          isNull(programExamSeasons.endsAt),
        ),
      )
      .limit(1);
    return season ?? null;
  }

  private toSeasonDto(season: {
    id: string;
    boardExamDate: string;
    startsAt: Date;
    endsAt: Date | null;
  }): LeaderboardSeasonDto {
    return {
      id: season.id,
      boardExamDate: season.boardExamDate,
      startsAt: season.startsAt.toISOString(),
      endsAt: season.endsAt?.toISOString() ?? null,
    };
  }

  private assertBoardExamDate(boardExamDate: string): void {
    const parsed = new Date(`${boardExamDate}T00:00:00.000Z`);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(boardExamDate) ||
      Number.isNaN(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== boardExamDate
    ) {
      throw new BadRequestException(
        'Board exam date must be a valid YYYY-MM-DD date',
      );
    }
  }

  async getProgramProgress(
    userId: string,
    programId: string,
  ): Promise<ProgramProgressDto> {
    const programs = await this.coursesService.listPrograms();
    const program = programs.find((p) => p.id === programId);
    if (!program) {
      throw new NotFoundException('Program not found');
    }

    const [overview, streak, examData] = await Promise.all([
      this.learningService.getProgramOverview(userId, programId),
      this.learningService.getStreak(userId),
      this.examinationsService.listProgramExams(userId, programId),
    ]);

    const rootIndex = buildRootProjectionIndex(
      flattenTopicTreeNodes(overview.topics),
    );
    const rootSubjects =
      rootIndex.roots.length > 0
        ? rootIndex.roots.map((r) => ({ code: r.code, name: r.name }))
        : program.subjects;

    const projectedLessons = overview.lessons.map((lesson) => {
      const root = resolveRootTopic(rootIndex, {
        subjectId: lesson.subjectId,
        subjectCode: lesson.subjectCode,
      });
      return {
        ...lesson,
        subjectCode: root ? root.code : '__unmapped__',
      };
    });

    const projectedFlashcards = overview.flashcards.map((card) => {
      const root = resolveRootTopic(rootIndex, {
        subjectId: card.subjectId,
        subjectCode: card.subjectCode,
      });
      return {
        ...card,
        subjectCode: root ? root.code : '__unmapped__',
      };
    });

    return computeProgramProgress({
      program: { ...program, subjects: rootSubjects },
      streak,
      lessons: projectedLessons,
      flashcards: projectedFlashcards,
      attempts: examData.recentAttempts,
    });
  }

  async getCurrentProgramSeason(
    programId: string,
  ): Promise<LeaderboardSeasonDto | null> {
    await this.requireActiveProgram(programId);
    const season = await this.findCurrentSeason(programId);
    return season ? this.toSeasonDto(season) : null;
  }

  async createProgramSeason(
    programId: string,
    boardExamDate: string,
    createdBy: string,
  ): Promise<LeaderboardSeasonDto> {
    await this.requireActiveProgram(programId);
    this.assertBoardExamDate(boardExamDate);
    return this.requireDb().transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${`program-leaderboard-season:${programId}`}))`,
      );
      const now = new Date();
      await tx
        .update(programExamSeasons)
        .set({ endsAt: now })
        .where(
          and(
            eq(programExamSeasons.programId, programId),
            isNull(programExamSeasons.endsAt),
          ),
        );
      const [season] = await tx
        .insert(programExamSeasons)
        .values({
          programId,
          boardExamDate,
          startsAt: now,
          createdBy,
        })
        .returning({
          id: programExamSeasons.id,
          boardExamDate: programExamSeasons.boardExamDate,
          startsAt: programExamSeasons.startsAt,
          endsAt: programExamSeasons.endsAt,
        });
      return this.toSeasonDto(season);
    });
  }

  async correctCurrentProgramSchedule(
    programId: string,
    boardExamDate: string,
  ): Promise<LeaderboardSeasonDto> {
    await this.requireActiveProgram(programId);
    this.assertBoardExamDate(boardExamDate);
    return this.requireDb().transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${`program-leaderboard-season:${programId}`}))`,
      );
      const [season] = await tx
        .update(programExamSeasons)
        .set({ boardExamDate })
        .where(
          and(
            eq(programExamSeasons.programId, programId),
            isNull(programExamSeasons.endsAt),
          ),
        )
        .returning({
          id: programExamSeasons.id,
          boardExamDate: programExamSeasons.boardExamDate,
          startsAt: programExamSeasons.startsAt,
          endsAt: programExamSeasons.endsAt,
        });
      if (!season) throw new NotFoundException('No active season for Program');
      return this.toSeasonDto(season);
    });
  }

  async getXpRewards(programId: string): Promise<XpRewardsDto> {
    const [row] = await this.requireDb()
      .select({
        lesson: programXpRewards.lesson,
        flashcard: programXpRewards.flashcard,
        checkin: programXpRewards.checkin,
        perCorrect: programXpRewards.perCorrect,
        questionOfDay: programXpRewards.questionOfDay,
      })
      .from(programXpRewards)
      .where(eq(programXpRewards.programId, programId))
      .limit(1);
    return row ?? defaultRewards;
  }

  async updateXpRewards(programId: string, dto: XpRewardsDto): Promise<XpRewardsDto> {
    await this.requireActiveProgram(programId);
    const { lesson, flashcard, checkin, perCorrect, questionOfDay } = dto;
    const rewards = { lesson, flashcard, checkin, perCorrect, questionOfDay };
    await this.requireDb().insert(programXpRewards)
      .values({ programId, ...rewards })
      .onConflictDoUpdate({ target: programXpRewards.programId, set: rewards });
    return rewards;
  }

  async getSeasonXp(userId: string, programId: string): Promise<SeasonXpDto> {
    await this.requireActiveProgram(programId);
    if (!(await this.coursesService.isRegistered(userId, programId))) {
      throw new ForbiddenException('Program registration required');
    }
    const [season, rewards] = await Promise.all([this.findCurrentSeason(programId), this.getXpRewards(programId)]);
    if (!season) {
      return {
        ...rewards,
        seasonId: null,
        total: 0,
        lessonIds: [],
        completedOnlyIds: [],
        flashcardIds: [],
        checkedToday: false,
        exams: [],
      };
    }
    const [activity, stats, catalog] = await Promise.all([
      this.learningService.getPersonalSeasonActivity(
        programId,
        userId,
        season.startsAt,
      ),
      this.examinationsService.getLeaderboardExamStats(
        programId,
        [userId],
        season.startsAt,
        { perCorrect: rewards.perCorrect },
      ),
      this.examinationsService.listExamClassifications(programId),
    ]);
    const examStats = stats.users[0];
    const {
      lessonIds,
      completedOnlyIds,
      flashcardIds,
      checkinDays,
      checkedToday,
      questionOfDayCount,
    } = activity;
    return {
      ...rewards,
      seasonId: season.id,
      lessonIds,
      completedOnlyIds,
      flashcardIds,
      checkedToday,
      total:
        activityXp(
          rewards,
          lessonIds.length,
          completedOnlyIds.length,
          flashcardIds.length,
          checkinDays,
          questionOfDayCount,
        ) +
        (examStats?.examXp ?? 0),
      exams: catalog
        .filter(
          (exam) =>
            exam.isPublished &&
            (exam.examType === 'mock_board' || exam.examType === 'evaluation'),
        )
        .map(({ id, xpAward }) => {
          const correct = examStats?.bestCorrectByExam.get(id);
          return {
            examId: id,
            award: xpAward,
            earned:
              correct === undefined
                ? null
                : xpAward + correct * rewards.perCorrect,
          };
        }),
    };
  }

  async checkQuestionOfTheDay(
    userId: string,
    programId: string,
    questionId: string,
    answer: string,
  ) {
    await this.requireActiveProgram(programId);
    const result = await this.learningService.checkQuestionOfTheDay(
      userId,
      programId,
      questionId,
      answer,
    );
    const [season, rewards] = await Promise.all([
      this.findCurrentSeason(programId),
      this.getXpRewards(programId),
    ]);
    return {
      correct: result.correct,
      correctAnswer: result.correctAnswer,
      explanation: result.explanation,
      firstTry: result.firstTry,
      xpAwarded:
        result.correct &&
        result.firstTry &&
        season &&
        result.answeredAt >= season.startsAt
          ? rewards.questionOfDay
          : 0,
    };
  }

  async getProgramLeaderboards(
    userId: string,
    programId: string,
    options?: {
      period?: 'season' | 'weekly' | 'monthly';
      subjectCode?: string;
      scope?: 'program' | 'global';
    },
  ): Promise<ProgramLeaderboardsDto> {
    const period = options?.period ?? 'season';
    const scope = options?.scope ?? 'program';
    const subjectCode = options?.subjectCode?.trim() || undefined;

    const program = await this.requireActiveProgram(programId);
    if (!(await this.coursesService.isRegistered(userId, programId))) {
      throw new ForbiddenException('Program registration required');
    }

    const topicTree =
      typeof this.coursesService.listProgramTopicTree === 'function'
        ? await this.coursesService.listProgramTopicTree(programId)
        : [];
    const subjectsList = getRootTopicCodes(topicTree);

    const [season, rewards] = await Promise.all([this.findCurrentSeason(programId), this.getXpRewards(programId)]);
    if (!season && period === 'season') {
      return {
        programId,
        programCode: program.code,
        programName: program.name,
        period,
        scope,
        subjectCode: subjectCode ?? null,
        subjects: subjectsList,
        currentSeason: null,
        personalSummary: null,
        rewards,
        fairPlayRules: FAIR_PLAY_RULES,
        xp: [],
        averageExamScore: [],
        readiness: [],
        examActivity: [],
      };
    }

    const since = computeCompetitionWindowStart(
      period,
      season?.startsAt ?? new Date(Date.now() - 30 * 86_400_000),
    );

    const participantIds =
      scope === 'global' &&
      typeof this.usersService.listAllActiveRevieweeIds === 'function'
        ? await this.usersService.listAllActiveRevieweeIds()
        : await this.coursesService.listRegisteredUserIds(programId);

    const hasNewExamStats =
      typeof this.examinationsService.getLeaderboardExamStats === 'function';

    const [profiles, activity, examStatsResult] = await Promise.all([
      this.usersService.listLeaderboardProfiles(participantIds),
      this.learningService.getProgramSeasonActivity(
        programId,
        participantIds,
        since,
        { subjectCode, globalScope: scope === 'global' },
      ),
      hasNewExamStats
        ? this.examinationsService.getLeaderboardExamStats(
            programId,
            participantIds,
            since,
            { subjectCode, perCorrect: rewards.perCorrect, globalScope: scope === 'global' },
          )
        : this.examinationsService
            .getProgramSeasonExamStats(programId, participantIds, since)
            .then((rows) => ({
              users: rows.map((r) => ({
                ...r,
                uniqueExamsCompleted: r.completedAttempts,
                bestExamCorrectAnswers: 0,
                examXp: r.completedAttempts * DEFAULT_EXAM_XP_AWARD,
              })),
              flaggedAttemptsExcluded: 0,
            })),
    ]);

    const activityByUser = new Map(
      activity.users.map((row) => [row.userId, row]),
    );
    const examsByUser = new Map(
      examStatsResult.users.map((row) => [row.userId, row]),
    );

    const candidates = profiles.map((profile) => {
      const userActivity = activityByUser.get(profile.id);
      const userExams = examsByUser.get(profile.id);
      const lessonsCompleted = userActivity?.lessonsCompleted ?? 0;
      const flashcardsReviewed = userActivity?.flashcardsReviewed ?? 0;
      const checkinDays = userActivity?.checkinDays ?? 0;
      const questionOfDayCount = userActivity?.questionOfDayCount ?? 0;
      const completedAttempts = userExams?.completedAttempts ?? 0;
      const averageExamPct = userExams?.averageExamPct ?? null;
      const uniqueExamsCompleted = userExams?.uniqueExamsCompleted ?? 0;
      const bestExamCorrectAnswers = userExams?.bestExamCorrectAnswers ?? 0;

      const xp =
        activityXp(
          rewards,
          userActivity?.lessonsPerfected ?? 0,
          userActivity?.lessonsCompletedOnly ?? 0,
          flashcardsReviewed,
          checkinDays,
          questionOfDayCount,
        ) +
        (userExams?.examXp ??
          uniqueExamsCompleted * DEFAULT_EXAM_XP_AWARD +
            bestExamCorrectAnswers * rewards.perCorrect);

      return {
        userId: profile.id,
        displayName: profile.displayName,
        avatarUrl: profile.avatarUrl,
        hasSeasonActivity:
          lessonsCompleted +
            flashcardsReviewed +
            questionOfDayCount +
            completedAttempts >
          0,
        xp,
        averageExamPct,
        readiness: computeSeasonReadiness({
          lessonsCompleted,
          lessonsTotal: activity.lessonTotal,
          flashcardsReviewed,
          flashcardsTotal: activity.flashcardTotal,
          averageExamPct,
        }),
        completedAttempts,
      };
    });

    const xpBoard = rankLeaderboard(
      candidates
        .filter((c) => c.xp > 0)
        .map((c) => ({
          userId: c.userId,
          displayName: c.displayName,
          avatarUrl: c.avatarUrl,
          value: c.xp,
        })),
      userId,
    );
    const averageExamScoreBoard = rankLeaderboard(
      candidates.flatMap((candidate) =>
        candidate.averageExamPct === null
          ? []
          : [
              {
                userId: candidate.userId,
                displayName: candidate.displayName,
                avatarUrl: candidate.avatarUrl,
                value: candidate.averageExamPct,
              },
            ],
      ),
      userId,
    );
    const readinessBoard = rankLeaderboard(
      candidates
        .filter((candidate) => candidate.hasSeasonActivity)
        .map((candidate) => ({
          userId: candidate.userId,
          displayName: candidate.displayName,
          avatarUrl: candidate.avatarUrl,
          value: candidate.readiness,
        })),
      userId,
    );
    const examActivityBoard = rankLeaderboard(
      candidates
        .filter((candidate) => candidate.completedAttempts > 0)
        .map((candidate) => ({
          userId: candidate.userId,
          displayName: candidate.displayName,
          avatarUrl: candidate.avatarUrl,
          value: candidate.completedAttempts,
        })),
      userId,
    );

    const me = candidates.find((c) => c.userId === userId);
    const findRank = (board: LeaderboardEntryDto[]) =>
      board.find((entry) => entry.isCurrentUser)?.rank ?? null;

    return {
      programId,
      programCode: program.code,
      programName: program.name,
      period,
      scope,
      subjectCode: subjectCode ?? null,
      subjects: subjectsList,
      currentSeason: season ? this.toSeasonDto(season) : null,
      personalSummary: {
        totalParticipants: candidates.length,
        xpRank: findRank(xpBoard),
        xpValue: me?.xp ?? 0,
        averageScoreRank: findRank(averageExamScoreBoard),
        averageScoreValue: me?.averageExamPct ?? null,
        readinessRank: findRank(readinessBoard),
        readinessValue: me?.readiness ?? 0,
        examActivityRank: findRank(examActivityBoard),
        examActivityValue: me?.completedAttempts ?? 0,
        flaggedAttemptsExcluded: examStatsResult.flaggedAttemptsExcluded,
      },
      rewards,
      fairPlayRules: FAIR_PLAY_RULES,
      xp: xpBoard,
      averageExamScore: averageExamScoreBoard,
      readiness: readinessBoard,
      examActivity: examActivityBoard,
    };
  }
}
