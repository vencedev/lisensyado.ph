import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../db/db.module.js';
import type { Database } from '../../db/index.js';
import { flashcards, lessons, questions, subjects } from '../../db/schema.js';
import type {
  AuthoringFlashcardDto,
  AuthoringLessonDto,
  AuthoringQuestionDto,
  CreateFlashcardDto,
  CreateLessonDto,
  CreateQuestionDto,
  ProgramAuthoringDto,
} from './content.dto.js';

export type LessonItem = {
  id: string;
  subjectCode: string;
  title: string;
  summary: string;
  bodyMarkdown: string;
  isFreePreview: boolean;
};

export type PracticeQuestionItem = {
  id: string;
  subjectCode: string;
  type: string;
  prompt: string;
  choices: string[];
  isFreePreview: boolean;
};

export type FlashcardItem = {
  id: string;
  subjectCode: string;
  front: string;
  back: string;
  isFreePreview: boolean;
};

@Injectable()
export class ContentService {
  constructor(@Inject(DRIZZLE_DB) private readonly db: Database | null) {}

  private requireDb(): Database {
    if (!this.db) {
      throw new ServiceUnavailableException('Database is not configured');
    }
    return this.db;
  }

  async listProgramLessons(programId: string): Promise<LessonItem[]> {
    return this.requireDb()
      .select({
        id: lessons.id,
        subjectCode: subjects.code,
        title: lessons.title,
        summary: lessons.summary,
        bodyMarkdown: lessons.bodyMarkdown,
        isFreePreview: lessons.isFreePreview,
      })
      .from(lessons)
      .innerJoin(subjects, eq(lessons.subjectId, subjects.id))
      .where(eq(subjects.programId, programId))
      .orderBy(asc(subjects.sortOrder), asc(lessons.sortOrder));
  }

  async listProgramQuestions(
    programId: string,
  ): Promise<PracticeQuestionItem[]> {
    const rows = await this.requireDb()
      .select({
        id: questions.id,
        subjectCode: subjects.code,
        type: questions.type,
        prompt: questions.prompt,
        choicesJson: questions.choicesJson,
        isFreePreview: questions.isFreePreview,
      })
      .from(questions)
      .innerJoin(subjects, eq(questions.subjectId, subjects.id))
      .where(eq(subjects.programId, programId))
      .orderBy(asc(subjects.sortOrder));

    return rows.map((r) => ({
      id: r.id,
      subjectCode: r.subjectCode,
      type: r.type,
      prompt: r.prompt,
      choices: r.choicesJson ? (JSON.parse(r.choicesJson) as string[]) : [],
      isFreePreview: r.isFreePreview,
    }));
  }

  async listProgramFlashcards(programId: string): Promise<FlashcardItem[]> {
    return this.requireDb()
      .select({
        id: flashcards.id,
        subjectCode: subjects.code,
        front: flashcards.front,
        back: flashcards.back,
        isFreePreview: flashcards.isFreePreview,
      })
      .from(flashcards)
      .innerJoin(subjects, eq(flashcards.subjectId, subjects.id))
      .where(eq(subjects.programId, programId))
      .orderBy(asc(subjects.sortOrder), asc(flashcards.sortOrder));
  }

  async findQuestionAnswerKey(questionId: string) {
    const [row] = await this.requireDb()
      .select({
        id: questions.id,
        programId: subjects.programId,
        type: questions.type,
        answerKey: questions.answerKey,
        explanation: questions.explanation,
        isFreePreview: questions.isFreePreview,
      })
      .from(questions)
      .innerJoin(subjects, eq(questions.subjectId, subjects.id))
      .where(eq(questions.id, questionId))
      .limit(1);
    return row ?? null;
  }

  async listExamCandidateQuestions(programId: string) {
    return this.requireDb()
      .select({
        id: questions.id,
        version: questions.version,
        subjectCode: subjects.code,
        type: questions.type,
        prompt: questions.prompt,
        choicesJson: questions.choicesJson,
        answerKey: questions.answerKey,
      })
      .from(questions)
      .innerJoin(subjects, eq(questions.subjectId, subjects.id))
      .where(eq(subjects.programId, programId))
      .orderBy(asc(subjects.sortOrder));
  }

  private async requireSubjectCode(subjectId: string): Promise<string> {
    const [sub] = await this.requireDb()
      .select({ code: subjects.code })
      .from(subjects)
      .where(eq(subjects.id, subjectId))
      .limit(1);
    if (!sub) {
      throw new NotFoundException('Subject not found');
    }
    return sub.code;
  }

  async getProgramAuthoring(programId: string): Promise<ProgramAuthoringDto> {
    const db = this.requireDb();
    const [subjectRows, lessonRows, questionRows, flashcardRows] =
      await Promise.all([
        db
          .select({
            id: subjects.id,
            code: subjects.code,
            name: subjects.name,
          })
          .from(subjects)
          .where(eq(subjects.programId, programId))
          .orderBy(asc(subjects.sortOrder)),
        db
          .select({
            id: lessons.id,
            subjectId: lessons.subjectId,
            subjectCode: subjects.code,
            title: lessons.title,
            summary: lessons.summary,
            bodyMarkdown: lessons.bodyMarkdown,
            isFreePreview: lessons.isFreePreview,
            sortOrder: lessons.sortOrder,
          })
          .from(lessons)
          .innerJoin(subjects, eq(lessons.subjectId, subjects.id))
          .where(eq(subjects.programId, programId))
          .orderBy(asc(subjects.sortOrder), asc(lessons.sortOrder)),
        db
          .select({
            id: questions.id,
            subjectId: questions.subjectId,
            subjectCode: subjects.code,
            type: questions.type,
            prompt: questions.prompt,
            choicesJson: questions.choicesJson,
            answerKey: questions.answerKey,
            explanation: questions.explanation,
            isFreePreview: questions.isFreePreview,
            version: questions.version,
          })
          .from(questions)
          .innerJoin(subjects, eq(questions.subjectId, subjects.id))
          .where(eq(subjects.programId, programId))
          .orderBy(asc(subjects.sortOrder)),
        db
          .select({
            id: flashcards.id,
            subjectId: flashcards.subjectId,
            subjectCode: subjects.code,
            front: flashcards.front,
            back: flashcards.back,
            isFreePreview: flashcards.isFreePreview,
            sortOrder: flashcards.sortOrder,
          })
          .from(flashcards)
          .innerJoin(subjects, eq(flashcards.subjectId, subjects.id))
          .where(eq(subjects.programId, programId))
          .orderBy(asc(subjects.sortOrder), asc(flashcards.sortOrder)),
      ]);

    return {
      subjects: subjectRows,
      lessons: lessonRows,
      questions: questionRows.map((q) => ({
        id: q.id,
        subjectId: q.subjectId,
        subjectCode: q.subjectCode,
        type: q.type,
        prompt: q.prompt,
        choices: q.choicesJson ? (JSON.parse(q.choicesJson) as string[]) : [],
        answerKey: q.answerKey,
        explanation: q.explanation,
        isFreePreview: q.isFreePreview,
        version: q.version,
      })),
      flashcards: flashcardRows,
    };
  }

  async createLesson(dto: CreateLessonDto): Promise<AuthoringLessonDto> {
    const subjectCode = await this.requireSubjectCode(dto.subjectId);
    const [created] = await this.requireDb()
      .insert(lessons)
      .values({
        subjectId: dto.subjectId,
        title: dto.title.trim(),
        summary: dto.summary.trim(),
        bodyMarkdown: dto.bodyMarkdown.trim(),
        isFreePreview: dto.isFreePreview ?? false,
        sortOrder: dto.sortOrder ?? 0,
      })
      .returning();

    return {
      id: created.id,
      subjectId: created.subjectId,
      subjectCode,
      title: created.title,
      summary: created.summary,
      bodyMarkdown: created.bodyMarkdown,
      isFreePreview: created.isFreePreview,
      sortOrder: created.sortOrder,
    };
  }

  async deleteLesson(lessonId: string): Promise<void> {
    const deleted = await this.requireDb()
      .delete(lessons)
      .where(eq(lessons.id, lessonId))
      .returning({ id: lessons.id });
    if (deleted.length === 0) {
      throw new NotFoundException('Lesson not found');
    }
  }

  async createQuestion(dto: CreateQuestionDto): Promise<AuthoringQuestionDto> {
    const cleanChoices =
      dto.choices?.map((c) => c.trim()).filter(Boolean) ?? [];
    if (dto.type === 'mcq' && cleanChoices.length < 2) {
      throw new BadRequestException(
        'MCQ questions require at least 2 choices',
      );
    }

    const subjectCode = await this.requireSubjectCode(dto.subjectId);
    const [created] = await this.requireDb()
      .insert(questions)
      .values({
        subjectId: dto.subjectId,
        type: dto.type,
        prompt: dto.prompt.trim(),
        choicesJson:
          dto.type === 'mcq' ? JSON.stringify(cleanChoices) : null,
        answerKey: dto.answerKey.trim(),
        explanation: dto.explanation.trim(),
        isFreePreview: dto.isFreePreview ?? false,
        version: 1,
      })
      .returning();

    return {
      id: created.id,
      subjectId: created.subjectId,
      subjectCode,
      type: created.type,
      prompt: created.prompt,
      choices: cleanChoices,
      answerKey: created.answerKey,
      explanation: created.explanation,
      isFreePreview: created.isFreePreview,
      version: created.version,
    };
  }

  async deleteQuestion(questionId: string): Promise<void> {
    const deleted = await this.requireDb()
      .delete(questions)
      .where(eq(questions.id, questionId))
      .returning({ id: questions.id });
    if (deleted.length === 0) {
      throw new NotFoundException('Question not found');
    }
  }

  async createFlashcard(
    dto: CreateFlashcardDto,
  ): Promise<AuthoringFlashcardDto> {
    const subjectCode = await this.requireSubjectCode(dto.subjectId);
    const [created] = await this.requireDb()
      .insert(flashcards)
      .values({
        subjectId: dto.subjectId,
        front: dto.front.trim(),
        back: dto.back.trim(),
        isFreePreview: dto.isFreePreview ?? false,
        sortOrder: dto.sortOrder ?? 0,
      })
      .returning();

    return {
      id: created.id,
      subjectId: created.subjectId,
      subjectCode,
      front: created.front,
      back: created.back,
      isFreePreview: created.isFreePreview,
      sortOrder: created.sortOrder,
    };
  }

  async deleteFlashcard(flashcardId: string): Promise<void> {
    const deleted = await this.requireDb()
      .delete(flashcards)
      .where(eq(flashcards.id, flashcardId))
      .returning({ id: flashcards.id });
    if (deleted.length === 0) {
      throw new NotFoundException('Flashcard not found');
    }
  }
}
