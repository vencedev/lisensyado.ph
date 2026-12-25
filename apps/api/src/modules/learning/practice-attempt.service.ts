import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../db/db.module.js';
import type { Database } from '../../db/index.js';
import {
  lessons,
  practiceAttempts,
  questions,
  subjects,
} from '../../db/schema.js';
import { parseDetailedSolutionJson } from '../content/content.service.js';
import { gradeAnswer } from '../content/grading.js';
import { CoursesService } from '../courses/courses.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import {
  MAX_PRACTICE_QUESTIONS,
  type LatestDiagnosticPerformanceDto,
  type PracticeAvailabilitySourceType,
  type PracticeAttemptDto,
  type PracticeAttemptSummaryDto,
  type PracticeAvailabilityDto,
  type PracticeSourceType,
  type SavePracticeAttemptAnswerDto,
  type StartDiagnosticAttemptDto,
  type StartPracticeAttemptDto,
  type SubmitPracticeAttemptDto,
} from './practice-attempt.dto.js';

type SnapshotItem =
  (typeof practiceAttempts.$inferSelect)['questionSnapshotJson'][number];

type DiagnosticQuestionCandidate = {
  questionId: string;
  subjectId: string;
  sourceLessonId: string | null;
  type: string;
  prompt: string;
  diagramSvg: string | null;
  choices: string[];
  answerKey: string;
  explanation: string;
  detailedSolutionJson: string | null;
};

export function selectOneQuestionPerLesson(
  lessonsToSample: Array<{ id: string; title: string; topicCode: string }>,
  candidates: DiagnosticQuestionCandidate[],
): SnapshotItem[] {
  const questionsByLesson = new Map<string, DiagnosticQuestionCandidate[]>();
  for (const candidate of candidates) {
    if (!candidate.sourceLessonId) continue;
    const list = questionsByLesson.get(candidate.sourceLessonId) ?? [];
    list.push(candidate);
    questionsByLesson.set(candidate.sourceLessonId, list);
  }

  const missingLessons = lessonsToSample
    .filter((lesson) => !questionsByLesson.has(lesson.id))
    .map((lesson) => lesson.title);
  if (missingLessons.length > 0) {
    throw new BadRequestException(
      `A diagnostic needs at least one eligible question for every lesson. Missing questions for: ${missingLessons.join(', ')}.`,
    );
  }

  return lessonsToSample.map((lesson) => {
    const selected = shuffle(questionsByLesson.get(lesson.id) ?? [])[0];
    if (!selected) {
      throw new BadRequestException(
        `A diagnostic question could not be selected for "${lesson.title}".`,
      );
    }
    return {
      questionId: selected.questionId,
      subjectId: selected.subjectId,
      subjectCode: lesson.topicCode,
      type: selected.type,
      prompt: selected.prompt,
      diagramSvg: selected.diagramSvg,
      choices: selected.choices,
      answerKey: selected.answerKey,
      explanation: selected.explanation,
      detailedSolutionJson: selected.detailedSolutionJson,
    };
  });
}

/** Collects a Topic node id and all descendant Subtopic ids from a subject list. */
export function collectDescendantSubjectIds(
  allSubjects: Array<{ id: string; parentId: string | null }>,
  rootId: string,
): Set<string> {
  const childrenByParent = new Map<string, string[]>();
  for (const s of allSubjects) {
    if (!s.parentId) continue;
    const list = childrenByParent.get(s.parentId) ?? [];
    list.push(s.id);
    childrenByParent.set(s.parentId, list);
  }
  const visited = new Set<string>([rootId]);
  const stack = [rootId];
  while (stack.length > 0) {
    const id = stack.pop()!;
    for (const childId of childrenByParent.get(id) ?? []) {
      if (!visited.has(childId)) {
        visited.add(childId);
        stack.push(childId);
      }
    }
  }
  return visited;
}

export function selectQuestionsByIds(
  pool: SnapshotItem[],
  questionIds: string[],
): SnapshotItem[] {
  const questionsById = new Map(
    pool.map((question) => [question.questionId, question]),
  );
  const selected = questionIds.flatMap((id) => {
    const question = questionsById.get(id);
    return question ? [question] : [];
  });
  if (selected.length !== questionIds.length) {
    throw new BadRequestException(
      'One or more selected questions are unavailable.',
    );
  }
  return selected;
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function parseChoices(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === 'string')
      : [];
  } catch {
    return [];
  }
}

@Injectable()
export class PracticeAttemptService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database | null,
    private readonly coursesService: CoursesService,
    private readonly paymentsService: PaymentsService,
  ) {}

  private requireDb(): Database {
    if (!this.db) {
      throw new ServiceUnavailableException('Database is not configured');
    }
    return this.db;
  }

  private async resolvePool(
    userId: string,
    sourceType: Exclude<PracticeSourceType, 'diagnostic' | 'random'>,
    sourceId: string,
  ): Promise<{
    programId: string;
    sourceTitle: string;
    pool: SnapshotItem[];
  }> {
    const db = this.requireDb();

    if (sourceType === 'lesson') {
      const [lesson] = await db
        .select({
          id: lessons.id,
          title: lessons.title,
          subjectId: lessons.subjectId,
          isFreePreview: lessons.isFreePreview,
          programId: subjects.programId,
          subjectCode: subjects.code,
        })
        .from(lessons)
        .innerJoin(subjects, eq(lessons.subjectId, subjects.id))
        .where(eq(lessons.id, sourceId))
        .limit(1);
      if (!lesson) throw new NotFoundException('Lesson not found');

      const registered = await this.coursesService.isRegistered(
        userId,
        lesson.programId,
      );
      if (!registered) throw new ForbiddenException('Program registration required');

      const entitled = await this.paymentsService.hasActiveEntitlement(
        userId,
        lesson.programId,
      );
      if (!entitled && !lesson.isFreePreview) {
        throw new ForbiddenException('Active subscription required for this lesson');
      }

      const rows = await db
        .select()
        .from(questions)
        .where(eq(questions.sourceLessonId, lesson.id));

      const eligible = rows.filter((q) => entitled || q.isFreePreview);
      return {
        programId: lesson.programId,
        sourceTitle: lesson.title,
        pool: eligible.map((q) => ({
          questionId: q.id,
          subjectId: q.subjectId,
          subjectCode: lesson.subjectCode,
          type: q.type,
          prompt: q.prompt,
          diagramSvg: q.diagramSvg,
          choices: parseChoices(q.choicesJson),
          answerKey: q.answerKey,
          explanation: q.explanation,
          detailedSolutionJson: q.detailedSolutionJson,
          groupKey: q.groupKey,
          groupOrder: q.groupOrder,
          group: q.groupJson,
        })),
      };
    }

    // Topic / Subtopic pool: include target topic + all descendant subtopics + their lessons
    const [topic] = await db
      .select({
        id: subjects.id,
        programId: subjects.programId,
        name: subjects.name,
        code: subjects.code,
      })
      .from(subjects)
      .where(eq(subjects.id, sourceId))
      .limit(1);
    if (!topic) throw new NotFoundException('Topic not found');

    const registered = await this.coursesService.isRegistered(
      userId,
      topic.programId,
    );
    if (!registered) throw new ForbiddenException('Program registration required');

    const entitled = await this.paymentsService.hasActiveEntitlement(
      userId,
      topic.programId,
    );

    const allSubjects = await db
      .select({
        id: subjects.id,
        parentId: subjects.parentId,
        code: subjects.code,
      })
      .from(subjects)
      .where(eq(subjects.programId, topic.programId));
    const codeById = new Map(allSubjects.map((s) => [s.id, s.code]));
    const subtreeIds = Array.from(
      collectDescendantSubjectIds(allSubjects, topic.id),
    );

    const directQuestions = await db
      .select()
      .from(questions)
      .where(inArray(questions.subjectId, subtreeIds));

    const subtreeLessons = await db
      .select({ id: lessons.id })
      .from(lessons)
      .where(inArray(lessons.subjectId, subtreeIds));
    const lessonIds = subtreeLessons.map((l) => l.id);
    const lessonQuestions =
      lessonIds.length > 0
        ? await db
            .select()
            .from(questions)
            .where(inArray(questions.sourceLessonId, lessonIds))
        : [];

    // Deduplicate by canonical question ID
    const byId = new Map<string, typeof questions.$inferSelect>();
    for (const q of [...directQuestions, ...lessonQuestions]) {
      if (entitled || q.isFreePreview) {
        byId.set(q.id, q);
      }
    }

    return {
      programId: topic.programId,
      sourceTitle: `${topic.code} — ${topic.name}`,
      pool: Array.from(byId.values()).map((q) => ({
        questionId: q.id,
        subjectId: q.subjectId,
        subjectCode: codeById.get(q.subjectId) ?? topic.code,
        type: q.type,
        prompt: q.prompt,
        diagramSvg: q.diagramSvg,
        choices: parseChoices(q.choicesJson),
        answerKey: q.answerKey,
        explanation: q.explanation,
        detailedSolutionJson: q.detailedSolutionJson,
        groupKey: q.groupKey,
        groupOrder: q.groupOrder,
        group: q.groupJson,
      })),
    };
  }

  private toDto(row: typeof practiceAttempts.$inferSelect): PracticeAttemptDto {
    const revealAnswers = row.status === 'submitted';
    return {
      id: row.id,
      programId: row.programId,
      sourceType: row.sourceType as PracticeSourceType,
      sourceId: row.sourceId,
      sourceTitle: row.sourceTitle,
      requestedQuestionCount: row.requestedQuestionCount,
      questionCount: row.questionCount,
      status: row.status as 'in_progress' | 'submitted' | 'abandoned',
      correctCount: row.correctCount,
      scorePercentage: row.scorePercentage,
      timed: row.timed,
      durationSeconds: row.durationSeconds,
      expiresAt: row.expiresAt?.toISOString() ?? null,
      startedAt: row.startedAt.toISOString(),
      submittedAt: row.submittedAt ? row.submittedAt.toISOString() : null,
      questions: row.questionSnapshotJson.map((item) => {
        const selectedAnswer = row.answersJson?.[item.questionId] ?? null;
        if (!revealAnswers) {
          return {
            questionId: item.questionId,
            subjectCode: item.subjectCode,
            type: item.type,
            prompt: item.prompt,
            diagramSvg: item.diagramSvg,
            choices: item.choices,
            selectedAnswer,
            groupId: item.groupKey ?? null,
            groupOrder: item.groupOrder ?? null,
            group: item.group ?? null,
          };
        }
        const isCorrect =
          selectedAnswer !== null &&
          gradeAnswer(item.type, item.answerKey, selectedAnswer);
        return {
          questionId: item.questionId,
          subjectCode: item.subjectCode,
          type: item.type,
          prompt: item.prompt,
          diagramSvg: item.diagramSvg,
          choices: item.choices,
          selectedAnswer,
          isCorrect,
          correctAnswer: item.answerKey,
          explanation: item.explanation,
          detailedSolution: parseDetailedSolutionJson(item.detailedSolutionJson),
          groupId: item.groupKey ?? null,
          groupOrder: item.groupOrder ?? null,
          group: item.group ?? null,
        };
      }),
    };
  }

  private toSummaryDto(
    row: typeof practiceAttempts.$inferSelect,
  ): PracticeAttemptSummaryDto {
    return {
      id: row.id,
      sourceTitle: row.sourceTitle,
      questionCount: row.questionCount,
      status: row.status as 'in_progress' | 'submitted' | 'abandoned',
      correctCount: row.correctCount,
      scorePercentage: row.scorePercentage,
      timed: row.timed,
      expiresAt: row.expiresAt?.toISOString() ?? null,
      startedAt: row.startedAt.toISOString(),
      submittedAt: row.submittedAt?.toISOString() ?? null,
    };
  }

  async startDiagnosticAttempt(
    userId: string,
    dto: StartDiagnosticAttemptDto,
  ): Promise<PracticeAttemptDto> {
    if (dto.topicIds.length !== 3 || new Set(dto.topicIds).size !== 3) {
      throw new BadRequestException('Select exactly three Topics.');
    }

    const registered = await this.coursesService.isRegistered(
      userId,
      dto.programId,
    );
    if (!registered) throw new ForbiddenException('Program registration required');

    const db = this.requireDb();
    const rootTopics = await db
      .select({
        id: subjects.id,
        code: subjects.code,
        name: subjects.name,
        parentId: subjects.parentId,
      })
      .from(subjects)
      .where(
        and(
          eq(subjects.programId, dto.programId),
          inArray(subjects.id, dto.topicIds),
        ),
      );
    if (
      rootTopics.length !== 3 ||
      rootTopics.some((topic) => topic.parentId !== null)
    ) {
      throw new BadRequestException(
        'Select three top-level Topics from this Program.',
      );
    }

    const entitled = await this.paymentsService.hasActiveEntitlement(
      userId,
      dto.programId,
    );
    const allSubjects = await db
      .select({
        id: subjects.id,
        parentId: subjects.parentId,
        code: subjects.code,
      })
      .from(subjects)
      .where(eq(subjects.programId, dto.programId));
    const descendantsByRoot = new Map(
      rootTopics.map((topic) => [
        topic.id,
        collectDescendantSubjectIds(allSubjects, topic.id),
      ]),
    );
    const topicCodeBySubjectId = new Map<string, string>();
    for (const topic of rootTopics) {
      for (const subjectId of descendantsByRoot.get(topic.id) ?? []) {
        topicCodeBySubjectId.set(subjectId, topic.code);
      }
    }
    const selectedSubjectIds = Array.from(topicCodeBySubjectId.keys());
    const lessonRows =
      selectedSubjectIds.length > 0
        ? await db
            .select({
              id: lessons.id,
              title: lessons.title,
              subjectId: lessons.subjectId,
              isFreePreview: lessons.isFreePreview,
            })
            .from(lessons)
            .where(inArray(lessons.subjectId, selectedSubjectIds))
        : [];
    if (lessonRows.length === 0) {
      throw new BadRequestException(
        'The selected Topics do not contain any lessons to assess.',
      );
    }
    if (!entitled && lessonRows.some((lesson) => !lesson.isFreePreview)) {
      throw new ForbiddenException(
        'The diagnostic covers every lesson in the selected Topics. An active Program subscription is required to include locked lessons.',
      );
    }

    const lessonIds = lessonRows.map((lesson) => lesson.id);
    const questionRows = await db
      .select()
      .from(questions)
      .where(inArray(questions.sourceLessonId, lessonIds));
    const eligibleQuestions = questionRows.filter(
      (question) => entitled || question.isFreePreview,
    );
    const snapshot = selectOneQuestionPerLesson(
      lessonRows.map((lesson) => ({
        id: lesson.id,
        title: lesson.title,
        topicCode: topicCodeBySubjectId.get(lesson.subjectId) ?? '',
      })),
      eligibleQuestions.map((question) => ({
        questionId: question.id,
        subjectId: question.subjectId,
        sourceLessonId: question.sourceLessonId,
        type: question.type,
        prompt: question.prompt,
        diagramSvg: question.diagramSvg,
        choices: parseChoices(question.choicesJson),
        answerKey: question.answerKey,
        explanation: question.explanation,
        detailedSolutionJson: question.detailedSolutionJson,
      })),
    );
    const sourceTitle = `Wayfinder Diagnostic · ${rootTopics
      .map((topic) => `${topic.code} ${topic.name}`)
      .join(' · ')}`;
    const [created] = await db
      .insert(practiceAttempts)
      .values({
        userId,
        programId: dto.programId,
        sourceType: 'diagnostic',
        sourceId: dto.programId,
        sourceTitle,
        requestedQuestionCount: snapshot.length,
        questionCount: snapshot.length,
        questionSnapshotJson: snapshot,
        answersJson: {},
        status: 'in_progress',
      })
      .returning();

    return this.toDto(created);
  }

  async getLatestDiagnosticAttempt(
    userId: string,
    programId: string,
  ): Promise<PracticeAttemptDto | null> {
    const [row] = await this.requireDb()
      .select()
      .from(practiceAttempts)
      .where(
        and(
          eq(practiceAttempts.userId, userId),
          eq(practiceAttempts.programId, programId),
          eq(practiceAttempts.sourceType, 'diagnostic'),
          inArray(practiceAttempts.status, ['in_progress', 'submitted']),
        ),
      )
      .orderBy(desc(practiceAttempts.startedAt))
      .limit(1);
    return row ? this.toDto(row) : null;
  }

  async getLatestDiagnosticPerformance(
    userId: string,
    programId: string,
  ): Promise<LatestDiagnosticPerformanceDto | null> {
    const [row] = await this.requireDb()
      .select()
      .from(practiceAttempts)
      .where(
        and(
          eq(practiceAttempts.userId, userId),
          eq(practiceAttempts.programId, programId),
          eq(practiceAttempts.sourceType, 'diagnostic'),
          eq(practiceAttempts.status, 'submitted'),
        ),
      )
      .orderBy(desc(practiceAttempts.submittedAt))
      .limit(1);
    if (!row) return null;

    const byTopic = new Map<
      string,
      { correct: number; total: number }
    >();
    const answers = row.answersJson ?? {};
    for (const item of row.questionSnapshotJson) {
      const current = byTopic.get(item.subjectCode) ?? {
        correct: 0,
        total: 0,
      };
      current.total += 1;
      if (
        answers[item.questionId] !== undefined &&
        gradeAnswer(item.type, item.answerKey, answers[item.questionId])
      ) {
        current.correct += 1;
      }
      byTopic.set(item.subjectCode, current);
    }

    return {
      attemptId: row.id,
      scorePercentage: row.scorePercentage ?? 0,
      questionCount: row.questionCount,
      topics: Array.from(byTopic, ([subjectCode, result]) => ({
        subjectCode,
        ...result,
        accuracyPct: Math.round((result.correct / result.total) * 100),
      })),
    };
  }

  async getSubmittedPracticeSources(
    userId: string,
    programId: string,
  ): Promise<{ lessonIds: Set<string>; topicIds: Set<string> }> {
    const db = this.requireDb();
    const rows = await db
      .select({
        sourceType: practiceAttempts.sourceType,
        sourceId: practiceAttempts.sourceId,
        questionSnapshotJson: practiceAttempts.questionSnapshotJson,
      })
      .from(practiceAttempts)
      .where(
        and(
          eq(practiceAttempts.userId, userId),
          eq(practiceAttempts.programId, programId),
          eq(practiceAttempts.status, 'submitted'),
          inArray(practiceAttempts.sourceType, ['lesson', 'topic', 'random']),
        ),
      );

    const lessonIds = new Set<string>();
    const topicIds = new Set<string>();
    const randomQuestionIds = new Set<string>();

    for (const row of rows) {
      if (row.sourceType === 'lesson') {
        lessonIds.add(row.sourceId);
      } else if (row.sourceType === 'topic') {
        topicIds.add(row.sourceId);
      } else if (row.sourceType === 'random') {
        for (const item of row.questionSnapshotJson ?? []) {
          if (item.questionId) randomQuestionIds.add(item.questionId);
          if (item.subjectId) topicIds.add(item.subjectId);
        }
      }
    }

    if (randomQuestionIds.size > 0) {
      const questionRows = await db
        .select({
          sourceLessonId: questions.sourceLessonId,
          subjectId: questions.subjectId,
        })
        .from(questions)
        .where(inArray(questions.id, Array.from(randomQuestionIds)));
      for (const q of questionRows) {
        if (q.sourceLessonId) lessonIds.add(q.sourceLessonId);
        if (q.subjectId) topicIds.add(q.subjectId);
      }
    }

    return { lessonIds, topicIds };
  }

  async getAvailability(
    userId: string,
    sourceType: PracticeAvailabilitySourceType,
    sourceId: string,
  ): Promise<PracticeAvailabilityDto> {
    const { sourceTitle, pool } = await this.resolvePool(
      userId,
      sourceType,
      sourceId,
    );
    const availableCount = pool.length;
    const maxSelectableCount = Math.min(availableCount, MAX_PRACTICE_QUESTIONS);
    return {
      sourceType,
      sourceId,
      sourceTitle,
      availableCount,
      maxSelectableCount,
      defaultCount: Math.min(10, maxSelectableCount),
    };
  }

  async startAttempt(
    userId: string,
    dto: StartPracticeAttemptDto,
  ): Promise<PracticeAttemptDto> {
    if (
      dto.sourceType !== 'random' &&
      dto.questionCount > MAX_PRACTICE_QUESTIONS
    ) {
      throw new BadRequestException(
        `Topic and lesson practice is limited to ${MAX_PRACTICE_QUESTIONS} questions.`,
      );
    }
    if (dto.timed && (!dto.durationSeconds || dto.durationSeconds < 1)) {
      throw new BadRequestException(
        'A timed practice attempt needs a positive duration.',
      );
    }
    if (!dto.timed && dto.durationSeconds !== undefined) {
      throw new BadRequestException(
        'An untimed practice attempt cannot have a duration.',
      );
    }

    let programId: string;
    let sourceTitle: string;
    let pool: SnapshotItem[];
    if (dto.sourceType === 'random') {
      if (!dto.questionIds || dto.questionIds.length !== dto.questionCount) {
        throw new BadRequestException(
          'Provide the selected question IDs for random practice.',
        );
      }

      const registered = await this.coursesService.isRegistered(
        userId,
        dto.sourceId,
      );
      if (!registered) {
        throw new ForbiddenException('Program registration required');
      }
      const entitled = await this.paymentsService.hasActiveEntitlement(
        userId,
        dto.sourceId,
      );
      const rows = await this.requireDb()
        .select({
          questionId: questions.id,
          subjectId: questions.subjectId,
          subjectCode: subjects.code,
          type: questions.type,
          prompt: questions.prompt,
          diagramSvg: questions.diagramSvg,
          choicesJson: questions.choicesJson,
          answerKey: questions.answerKey,
          explanation: questions.explanation,
          detailedSolutionJson: questions.detailedSolutionJson,
          groupKey: questions.groupKey,
          groupOrder: questions.groupOrder,
          groupJson: questions.groupJson,
          isFreePreview: questions.isFreePreview,
        })
        .from(questions)
        .innerJoin(subjects, eq(questions.subjectId, subjects.id))
        .where(eq(subjects.programId, dto.sourceId));
      pool = rows
        .filter((question) => entitled || question.isFreePreview)
        .map((question) => ({
          questionId: question.questionId,
          subjectId: question.subjectId,
          subjectCode: question.subjectCode,
          type: question.type,
          prompt: question.prompt,
          diagramSvg: question.diagramSvg,
          choices: parseChoices(question.choicesJson),
          answerKey: question.answerKey,
          explanation: question.explanation,
          detailedSolutionJson: question.detailedSolutionJson,
          groupKey: question.groupKey,
          groupOrder: question.groupOrder,
          group: question.groupJson,
        }));
      pool = selectQuestionsByIds(pool, dto.questionIds);
      programId = dto.sourceId;
      sourceTitle = dto.sourceTitle?.trim() || 'Random Practice';
    } else {
      if (dto.questionIds) {
        throw new BadRequestException(
          'Selected question IDs are only supported for random practice.',
        );
      }
      ({ programId, sourceTitle, pool } = await this.resolvePool(
        userId,
        dto.sourceType,
        dto.sourceId,
      ));
    }
    if (pool.length === 0) {
      throw new BadRequestException(
        'No eligible practice questions are available for this source.',
      );
    }
    if (dto.questionCount > pool.length) {
      throw new BadRequestException(
        `Requested ${dto.questionCount} questions, but only ${pool.length} eligible questions are available.`,
      );
    }

    const selected =
      dto.sourceType === 'random'
        ? pool
        : shuffle(pool).slice(0, dto.questionCount);
    const startedAt = new Date();
    const [created] = await this.requireDb()
      .insert(practiceAttempts)
      .values({
        userId,
        programId,
        sourceType: dto.sourceType,
        sourceId: dto.sourceId,
        sourceTitle,
        requestedQuestionCount: dto.questionCount,
        questionCount: selected.length,
        questionSnapshotJson: selected,
        answersJson: {},
        status: 'in_progress',
        timed: Boolean(dto.timed),
        durationSeconds: dto.timed ? dto.durationSeconds! : null,
        expiresAt: dto.timed
          ? new Date(startedAt.getTime() + dto.durationSeconds! * 1000)
          : null,
        startedAt,
      })
      .returning();

    return this.toDto(created);
  }

  async listGeneratedAttempts(
    userId: string,
    programId: string,
  ): Promise<PracticeAttemptSummaryDto[]> {
    const rows = await this.requireDb()
      .select()
      .from(practiceAttempts)
      .where(
        and(
          eq(practiceAttempts.userId, userId),
          eq(practiceAttempts.programId, programId),
          eq(practiceAttempts.timed, true),
        ),
      )
      .orderBy(desc(practiceAttempts.startedAt))
      .limit(20);
    return rows.map((row) => this.toSummaryDto(row));
  }

  async getAttempt(
    userId: string,
    attemptId: string,
  ): Promise<PracticeAttemptDto> {
    const [row] = await this.requireDb()
      .select()
      .from(practiceAttempts)
      .where(eq(practiceAttempts.id, attemptId))
      .limit(1);
    if (!row || row.userId !== userId) {
      throw new NotFoundException('Practice attempt not found');
    }
    if (
      row.status === 'in_progress' &&
      row.timed &&
      row.expiresAt &&
      row.expiresAt.getTime() <= Date.now()
    ) {
      return this.submitAttempt(userId, attemptId, { answers: [] });
    }
    return this.toDto(row);
  }

  async saveAnswer(
    userId: string,
    attemptId: string,
    dto: SavePracticeAttemptAnswerDto,
  ): Promise<void> {
    const db = this.requireDb();
    const [row] = await db
      .select()
      .from(practiceAttempts)
      .where(eq(practiceAttempts.id, attemptId))
      .limit(1);
    if (!row || row.userId !== userId) {
      throw new NotFoundException('Practice attempt not found');
    }
    if (row.status !== 'in_progress') {
      throw new BadRequestException('Practice attempt is already finalized.');
    }
    if (!row.questionSnapshotJson.some((q) => q.questionId === dto.questionId)) {
      throw new NotFoundException('Question is not part of this practice attempt.');
    }
    if (row.timed && row.expiresAt && row.expiresAt.getTime() <= Date.now()) {
      await this.submitAttempt(userId, attemptId, { answers: [] });
      throw new BadRequestException('Timed practice attempt has expired.');
    }

    const [updated] = await db
      .update(practiceAttempts)
      .set({
        answersJson: sql`${practiceAttempts.answersJson} || ${JSON.stringify({
          [dto.questionId]: dto.answer,
        })}::jsonb`,
      })
      .where(
        and(
          eq(practiceAttempts.id, attemptId),
          eq(practiceAttempts.userId, userId),
          eq(practiceAttempts.status, 'in_progress'),
        ),
      )
      .returning({ id: practiceAttempts.id });
    if (!updated) {
      throw new BadRequestException('Practice attempt is already finalized.');
    }
  }

  async submitAttempt(
    userId: string,
    attemptId: string,
    dto: SubmitPracticeAttemptDto,
  ): Promise<PracticeAttemptDto> {
    const db = this.requireDb();
    const [row] = await db
      .select()
      .from(practiceAttempts)
      .where(eq(practiceAttempts.id, attemptId))
      .limit(1);
    if (!row || row.userId !== userId) {
      throw new NotFoundException('Practice attempt not found');
    }
    if (row.status === 'submitted') {
      return this.toDto(row);
    }

    const answerMap: Record<string, string> = { ...row.answersJson };
    for (const entry of dto.answers) {
      answerMap[entry.questionId] = entry.answer;
    }

    let correctCount = 0;
    for (const item of row.questionSnapshotJson) {
      const selected = answerMap[item.questionId];
      if (selected !== undefined && gradeAnswer(item.type, item.answerKey, selected)) {
        correctCount += 1;
      }
    }
    const scorePercentage =
      row.questionCount > 0
        ? Math.round((correctCount / row.questionCount) * 100)
        : 0;

    const [updated] = await db
      .update(practiceAttempts)
      .set({
        answersJson: answerMap,
        correctCount,
        scorePercentage,
        status: 'submitted',
        submittedAt: new Date(),
      })
      .where(eq(practiceAttempts.id, attemptId))
      .returning();

    return this.toDto(updated);
  }
}
