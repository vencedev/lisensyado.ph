import { Injectable, NotFoundException } from '@nestjs/common';
import { CoursesService } from '../courses/courses.service.js';
import { ExaminationsService } from '../examinations/examinations.service.js';
import { LearningService } from '../learning/learning.service.js';
import type {
  ExamScoreTrendDto,
  ProgramProgressDto,
  SubjectProgressDto,
} from './progress.dto.js';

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

@Injectable()
export class ProgressService {
  constructor(
    private readonly coursesService: CoursesService,
    private readonly learningService: LearningService,
    private readonly examinationsService: ExaminationsService,
  ) {}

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

    return computeProgramProgress({
      program,
      streak,
      lessons: overview.lessons,
      flashcards: overview.flashcards,
      attempts: examData.recentAttempts,
    });
  }
}
