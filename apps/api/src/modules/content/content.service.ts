import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { asc, eq, inArray } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../db/db.module.js';
import type { Database, DatabaseTransaction } from '../../db/index.js';
import { StorageService } from '../../common/storage.service.js';
import {
  flashcards,
  lessonMaterials,
  lessons,
  questions,
  subjects,
} from '../../db/schema.js';
import type {
  CreateLessonMaterialDto,
  CreateLessonVideoDto,
  AuthoringFlashcardDto,
  AuthoringLessonDto,
  AuthoringQuestionDto,
  CreateFlashcardDto,
  CreateLessonDto,
  CreateQuestionDto,
  EmbeddedLessonDocumentImportDto,
  ImportEmbeddedLessonDocumentDto,
  LessonMaterialDto,
  LessonMaterialUploadRequestDto,
  LessonMaterialUploadUrlDto,
  ProgramAuthoringDto,
  UpdateLessonDto,
} from './content.dto.js';

const MATERIAL_UPLOAD_POLICIES: Record<
  'pdf' | 'image',
  { contentTypes: Record<string, string>; maxBytes: number }
> = {
  pdf: {
    contentTypes: { 'application/pdf': 'pdf' },
    maxBytes: 25 * 1024 * 1024,
  },
  image: {
    contentTypes: {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
    },
    maxBytes: 10 * 1024 * 1024,
  },
};

function getUploadPolicy(type: 'pdf' | 'image', contentType: string) {
  const policy = MATERIAL_UPLOAD_POLICIES[type];
  const extension = policy.contentTypes[contentType];
  return extension ? { ...policy, extension } : null;
}

export function validateLessonMaterialUpload(
  dto: LessonMaterialUploadRequestDto,
): string {
  if (!Number.isSafeInteger(dto.contentLength) || dto.contentLength < 1) {
    throw new BadRequestException('Lesson material size is invalid');
  }
  const policy = getUploadPolicy(dto.type, dto.contentType);
  if (!policy) throw new BadRequestException('Unsupported material file type');
  if (dto.contentLength > policy.maxBytes) {
    throw new BadRequestException('Lesson material exceeds the size limit');
  }
  return policy.extension;
}

export function normalizeLessonVideoUrl(videoUrl: string): string {
  let url: URL;
  try {
    url = new URL(videoUrl);
  } catch {
    throw new BadRequestException('Video link must be a valid HTTPS URL');
  }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new BadRequestException('Video link must be a valid HTTPS URL');
  }
  return url.toString();
}

const SUPPORTED_EMBEDDED_BLOCK_TYPES = new Set([
  'heading',
  'paragraph',
  'list',
  'table',
  'math',
  'image',
  'callout',
  'code',
  'video',
  'columns',
  'diagram',
]);

export function normalizeEmbeddedLessonDocument(input: unknown): {
  document: Record<string, unknown>;
  warnings: string[];
} {
  const serializedInput = JSON.stringify(input);
  if (
    serializedInput &&
    Buffer.byteLength(serializedInput, 'utf8') > 5 * 1024 * 1024
  ) {
    throw new BadRequestException('Embedded lesson document exceeds the 5 MB limit');
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new BadRequestException('Embedded lesson document must be a JSON object');
  }
  const source = input as Record<string, unknown>;
  const warnings: string[] = [];
  const rawBlocks = Array.isArray(source.blocks) ? source.blocks : [];
  if (!Array.isArray(source.blocks)) {
    warnings.push('Missing blocks array; an empty document was created.');
  }

  const blocks = rawBlocks.flatMap((rawBlock, index) => {
    if (!rawBlock || typeof rawBlock !== 'object' || Array.isArray(rawBlock)) {
      warnings.push(`Block ${index + 1} was ignored because it is not an object.`);
      return [];
    }
    const block = rawBlock as Record<string, unknown>;
    const type = typeof block.type === 'string' ? block.type : '';
    if (!SUPPORTED_EMBEDDED_BLOCK_TYPES.has(type)) {
      warnings.push(
        `Block ${index + 1} type "${type || 'missing'}" is unsupported and was skipped.`,
      );
      return [];
    }
    if (type === 'diagram') {
      const svg = typeof block.svg === 'string' ? block.svg.trim() : '';
      if (!svg) {
        const diagramId =
          typeof block.diagramId === 'string' ? block.diagramId.trim() : '';
        warnings.push(
          diagramId
            ? `Block ${index + 1} references diagramId "${diagramId}" but has no portable SVG; the diagram was skipped.`
            : `Block ${index + 1} is a diagram without an SVG string and was skipped.`,
        );
        return [];
      }
      const unsafeSvg =
        !/^<svg\b/i.test(svg) ||
        /<\s*(script|iframe|object|embed|foreignObject)\b/i.test(svg) ||
        /\s(on[a-z]+)\s*=|javascript\s*:|(?:href|src)\s*=\s*[\"']https?:/i.test(
          svg,
        );
      if (unsafeSvg) {
        warnings.push(
          `Block ${index + 1} contains unsafe SVG and was skipped.`,
        );
        return [];
      }
    }
    const allowedKeys: Record<string, Set<string>> = {
      heading: new Set(['level', 'text']),
      paragraph: new Set(['text']),
      list: new Set(['ordered', 'items']),
      table: new Set(['headers', 'rows']),
      math: new Set(['latex', 'display']),
      image: new Set([
        'url',
        'src',
        'imageUrl',
        'dataUrl',
        'base64',
        'alt',
        'caption',
      ]),
      callout: new Set(['tone', 'text']),
      code: new Set(['language', 'text']),
      video: new Set(['url', 'title']),
      columns: new Set(['columns']),
      diagram: new Set(['svg', 'alt', 'caption']),
    };
    const normalized: Record<string, unknown> = {
      id:
        typeof block.id === 'string' && block.id.trim()
          ? block.id.trim()
          : randomUUID(),
      type,
    };
    for (const [key, value] of Object.entries(block)) {
      if (key === 'id' || key === 'type') continue;
      if (!allowedKeys[type]?.has(key)) {
        warnings.push(`Block ${index + 1} field "${key}" was ignored.`);
        continue;
      }
      if (type === 'image' && ['src', 'imageUrl', 'dataUrl', 'base64'].includes(key)) {
        if (typeof value !== 'string') continue;
        if (key === 'base64') {
          normalized.url = `data:image/png;base64,${value}`;
        } else {
          normalized.url = value;
        }
        continue;
      }
      normalized[key] = value;
    }
    return [normalized];
  });

  return {
    document: {
      version: 1,
      title: typeof source.title === 'string' ? source.title : '',
      blocks,
    },
    warnings,
  };
}

export type LessonItem = {
  id: string;
  subjectId: string;
  subjectCode: string;
  title: string;
  summary: string;
  bodyMarkdown: string;
  isFreePreview: boolean;
  documentObjectKey: string | null;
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
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database | null,
    private readonly storage: StorageService,
  ) {}

  private requireDb(): Database {
    if (!this.db) {
      throw new ServiceUnavailableException('Database is not configured');
    }
    return this.db;
  }

  async assertSubjectHasNoContent(
    tx: DatabaseTransaction,
    subjectId: string,
  ): Promise<void> {
    const [lesson] = await tx
      .select({ id: lessons.id })
      .from(lessons)
      .where(eq(lessons.subjectId, subjectId))
      .limit(1);
    const [question] = await tx
      .select({ id: questions.id })
      .from(questions)
      .where(eq(questions.subjectId, subjectId))
      .limit(1);
    const [flashcard] = await tx
      .select({ id: flashcards.id })
      .from(flashcards)
      .where(eq(flashcards.subjectId, subjectId))
      .limit(1);
    if (lesson || question || flashcard) {
      throw new ConflictException(
        'Remove all lessons, questions, and flashcards before deleting this Topic',
      );
    }
  }

  async listProgramLessons(programId: string): Promise<LessonItem[]> {
    return this.requireDb()
      .select({
        id: lessons.id,
        subjectId: lessons.subjectId,
        subjectCode: subjects.code,
        title: lessons.title,
        summary: lessons.summary,
        bodyMarkdown: lessons.bodyMarkdown,
        documentObjectKey: lessons.documentObjectKey,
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
            parentId: subjects.parentId,
            code: subjects.code,
            name: subjects.name,
            description: subjects.description,
            sortOrder: subjects.sortOrder,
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
    const materialsByLesson = await this.listLessonMaterials(
      lessonRows.map((lesson) => lesson.id),
    );

    return {
      subjects: subjectRows,
      lessons: lessonRows.map((lesson) => ({
        ...lesson,
        materials: materialsByLesson.get(lesson.id) ?? [],
      })),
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
      materials: [],
    };
  }

  async updateLesson(lessonId: string, dto: UpdateLessonDto): Promise<void> {
    const updated = await this.requireDb()
      .update(lessons)
      .set({
        title: dto.title.trim(),
        summary: dto.summary.trim(),
        bodyMarkdown: dto.bodyMarkdown.trim(),
      })
      .where(eq(lessons.id, lessonId))
      .returning({ id: lessons.id });

    if (updated.length === 0) {
      throw new NotFoundException('Lesson not found');
    }
  }

  async importEmbeddedLessonDocument(
    lessonId: string,
    dto: ImportEmbeddedLessonDocumentDto,
  ): Promise<EmbeddedLessonDocumentImportDto> {
    const lesson = await this.requireDb()
      .select({ id: lessons.id, documentObjectKey: lessons.documentObjectKey })
      .from(lessons)
      .where(eq(lessons.id, lessonId))
      .limit(1);
    if (!lesson[0]) throw new NotFoundException('Lesson not found');

    const normalized = normalizeEmbeddedLessonDocument(dto.document);
    const objectKey =
      lesson[0].documentObjectKey ?? `lesson-documents/${lessonId}/${randomUUID()}.json`;
    try {
      await this.storage.putTextObject(
        objectKey,
        JSON.stringify(normalized.document),
        'application/json',
      );
    } catch (error) {
      throw new ServiceUnavailableException(
        'Unable to store the embedded lesson document in object storage',
      );
    }
    await this.requireDb()
      .update(lessons)
      .set({ documentObjectKey: objectKey })
      .where(eq(lessons.id, lessonId));

    return { objectKey, warnings: normalized.warnings };
  }

  async getEmbeddedLessonDocument(
    lessonId: string,
  ): Promise<Record<string, unknown>> {
    const rows = await this.requireDb()
      .select({ documentObjectKey: lessons.documentObjectKey })
      .from(lessons)
      .where(eq(lessons.id, lessonId))
      .limit(1);
    if (!rows[0]?.documentObjectKey) {
      throw new NotFoundException('Embedded lesson document not found');
    }
    const text = await this.storage.getTextObject(rows[0].documentObjectKey);
    try {
      return JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new ServiceUnavailableException('Embedded lesson document is unreadable');
    }
  }

  async findAccessibleLesson(
    lessonId: string,
    _userId?: string,
  ): Promise<{ id: string; isFreePreview: boolean; programId: string; unlocked?: boolean } | null> {
    const rows = await this.requireDb()
      .select({
        id: lessons.id,
        isFreePreview: lessons.isFreePreview,
        programId: subjects.programId,
      })
      .from(lessons)
      .innerJoin(subjects, eq(lessons.subjectId, subjects.id))
      .where(eq(lessons.id, lessonId))
      .limit(1);
    if (!rows[0]) return null;
    return rows[0];
  }

  async listLessonMaterials(
    lessonIds: string[],
  ): Promise<Map<string, LessonMaterialDto[]>> {
    const materialsByLesson = new Map<string, LessonMaterialDto[]>();
    for (const lessonId of lessonIds) materialsByLesson.set(lessonId, []);
    if (lessonIds.length === 0) return materialsByLesson;

    const rows = await this.requireDb()
      .select()
      .from(lessonMaterials)
      .where(inArray(lessonMaterials.lessonId, lessonIds))
      .orderBy(asc(lessonMaterials.createdAt), asc(lessonMaterials.id));

    const presented = await Promise.all(
      rows.map(async (row) => ({
        lessonId: row.lessonId,
        material: await this.presentMaterial(row),
      })),
    );
    for (const item of presented) {
      materialsByLesson.get(item.lessonId)?.push(item.material);
    }
    return materialsByLesson;
  }

  async createLessonMaterialUploadUrl(
    lessonId: string,
    dto: LessonMaterialUploadRequestDto,
  ): Promise<LessonMaterialUploadUrlDto> {
    await this.requireLesson(lessonId);
    const extension = validateLessonMaterialUpload(dto);
    const objectKey = `lesson-materials/${lessonId}/${randomUUID()}.${extension}`;
    const uploadUrl = await this.storage.createPresignedUploadUrl(
      objectKey,
      dto.contentType,
      300,
      dto.contentLength,
    );
    return { uploadUrl, objectKey };
  }

  async addLessonMaterial(
    lessonId: string,
    dto: CreateLessonMaterialDto,
  ): Promise<LessonMaterialDto> {
    await this.requireLesson(lessonId);
    const prefix = `lesson-materials/${lessonId}/`;
    const objectName = dto.objectKey.startsWith(prefix)
      ? dto.objectKey.slice(prefix.length)
      : '';
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(pdf|jpg|png|webp)$/i.test(
        objectName,
      )
    ) {
      throw new BadRequestException('Invalid lesson material object key');
    }

    const title = dto.title.trim();
    if (!title) throw new BadRequestException('Material title is required');
    const metadata = await this.storage.getObjectMetadata(dto.objectKey);
    const contentType = metadata.contentType;
    const type =
      contentType === 'application/pdf'
        ? 'pdf'
        : contentType && getUploadPolicy('image', contentType)
          ? 'image'
          : null;
    if (!type || !contentType || !metadata.contentLength) {
      throw new BadRequestException('Uploaded lesson material is invalid');
    }
    const policy = getUploadPolicy(type, contentType);
    if (!policy || metadata.contentLength > policy.maxBytes) {
      throw new BadRequestException(
        'Uploaded lesson material exceeds the size limit',
      );
    }
    if (!dto.objectKey.endsWith(`.${policy.extension}`)) {
      throw new BadRequestException(
        'Uploaded lesson material type does not match',
      );
    }

    const [created] = await this.requireDb()
      .insert(lessonMaterials)
      .values({
        lessonId,
        title,
        type,
        objectKey: dto.objectKey,
        contentType,
        contentLength: metadata.contentLength,
      })
      .returning();
    return this.presentMaterial(created);
  }

  async addLessonVideoLink(
    lessonId: string,
    dto: CreateLessonVideoDto,
  ): Promise<LessonMaterialDto> {
    await this.requireLesson(lessonId);
    const videoUrl = normalizeLessonVideoUrl(dto.videoUrl);
    const title = dto.title.trim();
    if (!title) throw new BadRequestException('Video title is required');

    const [created] = await this.requireDb()
      .insert(lessonMaterials)
      .values({
        lessonId,
        title,
        type: 'video',
        videoUrl,
      })
      .returning();
    return this.presentMaterial(created);
  }

  async deleteLessonMaterial(materialId: string): Promise<void> {
    const [material] = await this.requireDb()
      .select()
      .from(lessonMaterials)
      .where(eq(lessonMaterials.id, materialId))
      .limit(1);
    if (!material) throw new NotFoundException('Lesson material not found');
    if (material.objectKey) await this.storage.deleteObject(material.objectKey);

    await this.requireDb()
      .delete(lessonMaterials)
      .where(eq(lessonMaterials.id, materialId));
  }

  async deleteLesson(lessonId: string): Promise<void> {
    const materialRows = await this.requireDb()
      .select({ objectKey: lessonMaterials.objectKey })
      .from(lessonMaterials)
      .where(eq(lessonMaterials.lessonId, lessonId));
    for (const material of materialRows) {
      if (material.objectKey)
        await this.storage.deleteObject(material.objectKey);
    }

    const deleted = await this.requireDb()
      .delete(lessons)
      .where(eq(lessons.id, lessonId))
      .returning({ id: lessons.id });
    if (deleted.length === 0) {
      throw new NotFoundException('Lesson not found');
    }
  }

  private async requireLesson(lessonId: string): Promise<void> {
    const [lesson] = await this.requireDb()
      .select({ id: lessons.id })
      .from(lessons)
      .where(eq(lessons.id, lessonId))
      .limit(1);
    if (!lesson) throw new NotFoundException('Lesson not found');
  }

  private async presentMaterial(
    material: typeof lessonMaterials.$inferSelect,
  ): Promise<LessonMaterialDto> {
    if (material.type === 'video') {
      if (!material.videoUrl)
        throw new Error('Video material is missing its URL');
      return {
        id: material.id,
        title: material.title,
        type: material.type,
        url: material.videoUrl,
        contentType: null,
      };
    }
    if (!material.objectKey)
      throw new Error('File material is missing its object key');
    return {
      id: material.id,
      title: material.title,
      type: material.type,
      url: await this.storage.createPresignedDownloadUrl(
        material.objectKey,
        3600,
        'inline',
      ),
      contentType: material.contentType,
    };
  }

  async createQuestion(dto: CreateQuestionDto): Promise<AuthoringQuestionDto> {
    const cleanChoices =
      dto.choices?.map((c) => c.trim()).filter(Boolean) ?? [];
    if (dto.type === 'mcq' && cleanChoices.length < 2) {
      throw new BadRequestException('MCQ questions require at least 2 choices');
    }

    const subjectCode = await this.requireSubjectCode(dto.subjectId);
    const [created] = await this.requireDb()
      .insert(questions)
      .values({
        subjectId: dto.subjectId,
        type: dto.type,
        prompt: dto.prompt.trim(),
        choicesJson: dto.type === 'mcq' ? JSON.stringify(cleanChoices) : null,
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
