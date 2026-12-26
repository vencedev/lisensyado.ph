import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import { and, asc, eq, exists, gt, inArray, isNull, or, sql } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../db/db.module.js';
import type { Database, DatabaseTransaction } from '../../db/index.js';
import { StorageService } from '../../common/storage.service.js';
import {
  IMAGE_UPLOAD_EXTENSIONS,
  matchesImageSignature,
} from '../../common/image-upload.js';
import { groupQuestionRowsByProblem } from './question-problem-groups.js';
import {
  flashcards,
  lessonAssets,
  lessonDrafts,
  lessonEditorLocks,
  lessonMaterials,
  lessonAssessmentItems,
  lessons,
  type QuestionGroupSnapshot,
  questions,
  subjects,
} from '../../db/schema.js';
import { MAX_LESSON_MATERIAL_CONTENT_LENGTH } from './content.dto.js';
import type {
  CreateLessonMaterialDto,
  CreateLessonVideoDto,
  AuthoringFlashcardDto,
  AuthoringLessonDto,
  AuthoringQuestionDto,
  CreateFlashcardDto,
  CreateLessonDto,
  CreateQuestionDto,
  DetailedSolutionDto,
  EmbeddedLessonDocumentImportDto,
  EmbeddedLessonDocumentPreviewDto,
  ImportEmbeddedLessonDocumentDto,
  LessonMaterialDto,
  LessonMaterialUploadRequestDto,
  LessonMaterialUploadUrlDto,
  ProgramAuthoringDto,
  UpdateLessonDto,
} from './content.dto.js';

const MATERIAL_UPLOAD_POLICIES: Record<
  'pdf' | 'image',
  { contentTypes: Record<string, string> }
> = {
  pdf: {
    contentTypes: { 'application/pdf': 'pdf' },
  },
  image: {
    contentTypes: IMAGE_UPLOAD_EXTENSIONS,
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
  if (dto.contentLength > MAX_LESSON_MATERIAL_CONTENT_LENGTH) {
    throw new BadRequestException(
      'Lesson material exceeds the supported storage size',
    );
  }
  const policy = getUploadPolicy(dto.type, dto.contentType);
  if (!policy) throw new BadRequestException('Unsupported material file type');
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
  'question',
  'flashcard',
  'toc',
]);

function isSafeInlineSvg(svg: string): boolean {
  return (
    /^<svg\b/i.test(svg) &&
    !/<\s*(script|iframe|object|embed|foreignObject)\b/i.test(svg) &&
    !/\s(on[a-z]+)\s*=|javascript\s*:|(?:href|src)\s*=\s*["']https?:/i.test(svg)
  );
}

export function normalizeDetailedSolution(
  raw: unknown,
): DetailedSolutionDto | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const toStringList = (val: unknown) =>
    Array.isArray(val)
      ? val
          .filter((item): item is string => typeof item === 'string')
          .map((item) => item.trim())
          .filter(Boolean)
      : [];
  const givenValues = toStringList(obj.givenValues);
  const requiredVariables = toStringList(obj.requiredVariables);
  const formulaSelection =
    typeof obj.formulaSelection === 'string' ? obj.formulaSelection.trim() : '';
  const steps = toStringList(obj.steps);
  const unitsAndFinalAnswer =
    typeof obj.unitsAndFinalAnswer === 'string'
      ? obj.unitsAndFinalAnswer.trim()
      : '';
  const engineeringConcept =
    typeof obj.engineeringConcept === 'string'
      ? obj.engineeringConcept.trim()
      : '';
  const incorrectChoices = Array.isArray(obj.incorrectChoices)
    ? obj.incorrectChoices
        .filter(
          (entry): entry is Record<string, unknown> =>
            Boolean(entry) &&
            typeof entry === 'object' &&
            !Array.isArray(entry),
        )
        .map((entry) => ({
          choice: typeof entry.choice === 'string' ? entry.choice.trim() : '',
          reason: typeof entry.reason === 'string' ? entry.reason.trim() : '',
        }))
        .filter((entry) => entry.choice && entry.reason)
    : [];

  if (
    givenValues.length === 0 &&
    requiredVariables.length === 0 &&
    !formulaSelection &&
    steps.length === 0 &&
    !unitsAndFinalAnswer &&
    !engineeringConcept &&
    incorrectChoices.length === 0
  ) {
    return null;
  }

  return {
    givenValues,
    requiredVariables,
    formulaSelection,
    steps,
    unitsAndFinalAnswer,
    engineeringConcept,
    incorrectChoices,
  };
}

export function parseDetailedSolutionJson(
  raw: string | null | undefined,
): DetailedSolutionDto | null {
  if (!raw) return null;
  try {
    return normalizeDetailedSolution(JSON.parse(raw));
  } catch {
    return null;
  }
}

function parseChoicesJson(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
}

type ImportedQuestion = {
  sourceItemId: string;
  groupId?: string;
  order?: number;
  type: 'mcq' | 'numerical';
  tags: string[];
  prompt: string;
  diagram: string;
  choices: string[];
  answerKey: string;
  accepted?: number[];
  tol?: number;
  explanation: string;
  detailedSolution: DetailedSolutionDto | null;
};

type ImportedFlashcard = {
  sourceItemId: string;
  front: string;
  back: string;
};

export function normalizeEmbeddedLessonDocument(input: unknown): {
  document: Record<string, unknown>;
  warnings: string[];
  questionGroups: QuestionGroupSnapshot[];
  questions: ImportedQuestion[];
  flashcards: ImportedFlashcard[];
} {
  const serializedInput = JSON.stringify(input);
  if (
    serializedInput &&
    Buffer.byteLength(serializedInput, 'utf8') > 5 * 1024 * 1024
  ) {
    throw new BadRequestException(
      'Embedded lesson document exceeds the 5 MB limit',
    );
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new BadRequestException(
      'Embedded lesson document must be a JSON object',
    );
  }
  const source = input as Record<string, unknown>;
  const warnings: string[] = [];
  if (source.warnings !== undefined) {
    if (!Array.isArray(source.warnings)) {
      warnings.push('The warnings field must be an array; it was ignored.');
    } else {
      for (const [index, sourceWarning] of source.warnings.entries()) {
        if (typeof sourceWarning !== 'string' || !sourceWarning.trim()) {
          warnings.push(
            `Source warning ${index + 1} was ignored because it is not text.`,
          );
          continue;
        }
        warnings.push(`Source note: ${sourceWarning.trim().slice(0, 500)}`);
      }
    }
  }
  const rawBlocks = Array.isArray(source.blocks) ? source.blocks : [];
  if (!Array.isArray(source.blocks)) {
    warnings.push('Missing blocks array; an empty document was created.');
  }

  const blocks = rawBlocks.flatMap((rawBlock, index) => {
    if (!rawBlock || typeof rawBlock !== 'object' || Array.isArray(rawBlock)) {
      warnings.push(
        `Block ${index + 1} was ignored because it is not an object.`,
      );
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
      if (!isSafeInlineSvg(svg)) {
        warnings.push(
          `Block ${index + 1} contains unsafe SVG and was skipped.`,
        );
        return [];
      }
    }
    if (type === 'video' && block.url) {
      if (typeof block.url !== 'string')
        throw new BadRequestException('Expected a video URL.');
      const url = new URL(normalizeLessonVideoUrl(block.url));
      const host = url.hostname.replace(/^www\./, '');
      const youtube = [
        'youtube.com',
        'm.youtube.com',
        'youtube-nocookie.com',
        'youtu.be',
      ].includes(host);
      const vimeo = ['vimeo.com', 'player.vimeo.com'].includes(host);
      const id =
        host === 'youtu.be'
          ? url.pathname.slice(1)
          : url.pathname === '/watch'
            ? url.searchParams.get('v')
            : /^\/(?:embed|shorts|live)\/([^/]+)\/?$/.exec(url.pathname)?.[1];
      const supported = youtube
        ? /^[a-zA-Z0-9_-]{11}$/.test(id ?? '')
        : vimeo
          ? /^\/(?:video\/)?\d+\/?$/.test(url.pathname)
          : /\.(mp4|webm|ogg)$/i.test(url.pathname);
      if (!supported || block.assetId) {
        throw new BadRequestException(
          'Choose one uploaded video or a supported HTTPS video link.',
        );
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
        'assetId',
        'alt',
        'caption',
      ]),
      callout: new Set(['tone', 'text']),
      code: new Set(['language', 'text']),
      video: new Set(['url', 'assetId', 'captionsAssetId', 'title']),
      columns: new Set(['columns']),
      diagram: new Set(['svg', 'alt', 'caption']),
      question: new Set([
        'questionId',
        'itemKey',
        'questionType',
        'groupId',
        'order',
        'tags',
        'prompt',
        'diagramSvg',
        'assetId',
        'imageAlt',
        'imageCaption',
        'choices',
        'answerKey',
        'accepted',
        'tol',
        'explanation',
        'detailedSolution',
      ]),
      flashcard: new Set([
        'flashcardId',
        'itemKey',
        'front',
        'back',
      ]),
      toc: new Set(['title']),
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
      if (
        type === 'image' &&
        ['src', 'imageUrl', 'dataUrl', 'base64'].includes(key)
      ) {
        if (typeof value !== 'string') continue;
        if (key === 'base64') {
          normalized.url = `data:image/png;base64,${value}`;
        } else {
          normalized.url = value;
        }
        continue;
      }
      if (type === 'table' && key === 'rows' && Array.isArray(value)) {
        normalized.rows = value.map((rawRow, rIdx) => {
          if (!Array.isArray(rawRow)) return [];
          return rawRow.map((rawCell, cIdx) => {
            if (rawCell === null || rawCell === undefined) return '';
            if (typeof rawCell === 'string' || typeof rawCell === 'number') {
              return rawCell;
            }
            if (typeof rawCell === 'object' && !Array.isArray(rawCell)) {
              const cell = rawCell as Record<string, unknown>;
              const out: Record<string, unknown> = {};
              if (typeof cell.text === 'string') out.text = cell.text;
              if (Array.isArray(cell.lines)) {
                out.lines = cell.lines.filter(
                  (line): line is string => typeof line === 'string',
                );
              }
              if (
                cell.diagram &&
                typeof cell.diagram === 'object' &&
                !Array.isArray(cell.diagram)
              ) {
                const diag = cell.diagram as Record<string, unknown>;
                const svg = typeof diag.svg === 'string' ? diag.svg.trim() : '';
                if (svg && isSafeInlineSvg(svg)) {
                  out.diagram = {
                    svg,
                    alt: typeof diag.alt === 'string' ? diag.alt : '',
                    ...(typeof diag.caption === 'string'
                      ? { caption: diag.caption }
                      : {}),
                  };
                } else if (svg) {
                  warnings.push(
                    `Block ${index + 1} table cell (${rIdx + 1},${cIdx + 1}) contains unsafe SVG and was skipped.`,
                  );
                }
              }
              if (
                cell.image &&
                typeof cell.image === 'object' &&
                !Array.isArray(cell.image)
              ) {
                const img = cell.image as Record<string, unknown>;
                if (typeof img.url === 'string' && img.url.trim()) {
                  out.image = {
                    url: img.url.trim(),
                    alt: typeof img.alt === 'string' ? img.alt : '',
                    ...(typeof img.caption === 'string'
                      ? { caption: img.caption }
                      : {}),
                  };
                }
              }
              return out;
            }
            return '';
          });
        });
        continue;
      }
      if (type === 'video' && key === 'url') {
        if (typeof value === 'string' && value.trim())
          normalized.url = normalizeLessonVideoUrl(value);
        continue;
      }
      if (key === 'groupId' && typeof value === 'string') {
        if (value.trim()) normalized.groupId = value.trim();
        continue;
      }
      if (['assetId', 'captionsAssetId'].includes(key) && !value) continue;
      if (
        ['imageCaption', 'imageAlt'].includes(key) &&
        typeof value !== 'string'
      )
        continue;
      normalized[key] = value;
    }
    return [normalized];
  });

  const normalizeItemId = (
    item: Record<string, unknown>,
    content: Record<string, unknown>,
    category: string,
    index: number,
    seenIds: Set<string>,
  ): string | null => {
    let id: string;
    if (item.id === undefined) {
      id = createHash('sha256')
        .update(JSON.stringify(content))
        .digest('hex')
        .slice(0, 32);
    } else if (
      typeof item.id === 'string' &&
      item.id.trim().length > 0 &&
      item.id.trim().length <= 128
    ) {
      id = item.id.trim();
    } else {
      warnings.push(
        `${category} ${index + 1} was skipped because its id must be a non-empty string of at most 128 characters.`,
      );
      return null;
    }

    if (seenIds.has(id)) {
      warnings.push(
        `${category} ${index + 1} duplicates an earlier id and was skipped.`,
      );
      return null;
    }
    seenIds.add(id);
    return id;
  };

  const normalizeQuestions = (): ImportedQuestion[] => {
    if (source.questions !== undefined && !Array.isArray(source.questions)) {
      warnings.push('The questions field must be an array; it was ignored.');
    }

    const seenIds = new Set<string>();
    const sourceQuestions = Array.isArray(source.questions)
      ? source.questions
      : [];
    const existingIds = new Set(
      sourceQuestions.flatMap((raw) =>
        raw && typeof raw === 'object' && !Array.isArray(raw) &&
        typeof (raw as Record<string, unknown>).id === 'string'
          ? [(raw as Record<string, unknown>).id as string]
          : [],
      ),
    );
    const inlineQuestions = blocks.flatMap((block) =>
      block.type === 'question' &&
      typeof block.itemKey === 'string' &&
      !existingIds.has(block.itemKey)
        ? [{
            id: block.itemKey,
            type: block.questionType,
            groupId: block.groupId,
            order: block.order,
            tags: block.tags,
            prompt: block.prompt,
            diagram: block.diagramSvg,
            choices: block.choices,
            answerKey: block.answerKey,
            accepted: block.accepted,
            tol: block.tol,
            explanation: block.explanation,
            detailedSolution: block.detailedSolution,
          }]
        : [],
    );
    return [...sourceQuestions, ...inlineQuestions].flatMap((rawQuestion, index) => {
      if (
        !rawQuestion ||
        typeof rawQuestion !== 'object' ||
        Array.isArray(rawQuestion)
      ) {
        warnings.push(
          `Question ${index + 1} was skipped because it is not an object.`,
        );
        return [];
      }

      const question = rawQuestion as Record<string, unknown>;
      const type = question.type;
      const prompt =
        typeof question.prompt === 'string' ? question.prompt.trim() : '';
      const answerKey =
        typeof question.answerKey === 'string' ? question.answerKey.trim() : '';
      const explanation =
        typeof question.explanation === 'string'
          ? question.explanation.trim()
          : '';
      const choices = Array.isArray(question.choices)
        ? question.choices.map((choice) =>
            typeof choice === 'string' ? choice.trim() : '',
          )
        : [];

      if (type !== 'mcq' && type !== 'numerical') {
        warnings.push(
          `Question ${index + 1} has an unsupported type and was skipped.`,
        );
        return [];
      }
      if (prompt.length < 3 || !answerKey || explanation.length < 2) {
        warnings.push(
          `Question ${index + 1} is missing a valid prompt, answerKey, or explanation and was skipped.`,
        );
        return [];
      }
      if (
        type === 'mcq' &&
        (choices.length < 2 || choices.some((choice) => !choice))
      ) {
        warnings.push(
          `Question ${index + 1} is an MCQ without at least two non-empty choices and was skipped.`,
        );
        return [];
      }
      if (
        type === 'numerical' &&
        question.choices !== undefined &&
        question.choices !== null
      ) {
        warnings.push(
          `Question ${index + 1} choices were ignored for a numerical question.`,
        );
      }

      const rawTags = question.tags;
      let tags: string[] = [];
      if (rawTags !== undefined) {
        if (!Array.isArray(rawTags)) {
          warnings.push(
            `Question ${index + 1} tags must be an array; ignored.`,
          );
        } else {
          tags = rawTags
            .filter((tag): tag is string => typeof tag === 'string')
            .map((tag) => tag.trim())
            .filter(Boolean)
            .slice(0, 12);
        }
      }

      let diagram = '';
      if (question.diagram !== undefined && question.diagram !== null) {
        if (typeof question.diagram !== 'string') {
          warnings.push(
            `Question ${index + 1} diagram must be a string; ignored.`,
          );
        } else if (question.diagram.trim()) {
          const candidateSvg = question.diagram.trim();
          if (isSafeInlineSvg(candidateSvg)) {
            diagram = candidateSvg;
          } else {
            warnings.push(
              `Question ${index + 1} diagram contains unsafe SVG and was skipped.`,
            );
          }
        }
      }

      const detailedSolution = normalizeDetailedSolution(
        question.detailedSolution,
      );

      const groupId =
        typeof question.groupId === 'string' && question.groupId.trim()
          ? question.groupId.trim()
          : undefined;
      const order =
        typeof question.order === 'number' &&
        Number.isInteger(question.order) &&
        question.order > 0
          ? question.order
          : undefined;
      const accepted = Array.isArray(question.accepted)
        ? question.accepted.filter(
            (n): n is number => typeof n === 'number' && Number.isFinite(n),
          )
        : undefined;
      const tol =
        typeof question.tol === 'number' &&
        Number.isFinite(question.tol) &&
        question.tol >= 0
          ? question.tol
          : undefined;

      const normalizedContent: Omit<ImportedQuestion, 'sourceItemId'> = {
        ...(groupId ? { groupId } : {}),
        ...(order !== undefined ? { order } : {}),
        type,
        tags,
        prompt,
        diagram,
        choices: type === 'mcq' ? choices : [],
        answerKey,
        ...(accepted && accepted.length > 0 ? { accepted } : {}),
        ...(tol !== undefined ? { tol } : {}),
        explanation,
        detailedSolution,
      };
      const sourceItemId = normalizeItemId(
        question,
        normalizedContent,
        'Question',
        index,
        seenIds,
      );
      if (!sourceItemId) return [];

      for (const key of Object.keys(question)) {
        if (
          ![
            'id',
            'groupId',
            'order',
            'type',
            'tags',
            'prompt',
            'diagram',
            'choices',
            'answerKey',
            'accepted',
            'tol',
            'explanation',
            'detailedSolution',
          ].includes(key)
        ) {
          warnings.push(`Question ${index + 1} field "${key}" was ignored.`);
        }
      }
      return [{ sourceItemId, ...normalizedContent }];
    });
  };

  const normalizeFlashcards = (): ImportedFlashcard[] => {
    if (source.flashcards !== undefined && !Array.isArray(source.flashcards)) {
      warnings.push('The flashcards field must be an array; it was ignored.');
    }

    const seenIds = new Set<string>();
    const sourceFlashcards = Array.isArray(source.flashcards)
      ? source.flashcards
      : [];
    const existingIds = new Set(
      sourceFlashcards.flatMap((raw) =>
        raw && typeof raw === 'object' && !Array.isArray(raw) &&
        typeof (raw as Record<string, unknown>).id === 'string'
          ? [(raw as Record<string, unknown>).id as string]
          : [],
      ),
    );
    const inlineFlashcards = blocks.flatMap((block) =>
      block.type === 'flashcard' &&
      typeof block.itemKey === 'string' &&
      !existingIds.has(block.itemKey)
        ? [{ id: block.itemKey, front: block.front, back: block.back }]
        : [],
    );
    return [...sourceFlashcards, ...inlineFlashcards].flatMap((rawFlashcard, index) => {
      if (
        !rawFlashcard ||
        typeof rawFlashcard !== 'object' ||
        Array.isArray(rawFlashcard)
      ) {
        warnings.push(
          `Flashcard ${index + 1} was skipped because it is not an object.`,
        );
        return [];
      }

      const flashcard = rawFlashcard as Record<string, unknown>;
      const front =
        typeof flashcard.front === 'string' ? flashcard.front.trim() : '';
      const back =
        typeof flashcard.back === 'string' ? flashcard.back.trim() : '';
      if (front.length < 2 || back.length < 2) {
        warnings.push(
          `Flashcard ${index + 1} is missing valid front or back content and was skipped.`,
        );
        return [];
      }

      const sourceItemId = normalizeItemId(
        flashcard,
        { front, back },
        'Flashcard',
        index,
        seenIds,
      );
      if (!sourceItemId) return [];

      for (const key of Object.keys(flashcard)) {
        if (!['id', 'front', 'back'].includes(key)) {
          warnings.push(`Flashcard ${index + 1} field "${key}" was ignored.`);
        }
      }
      return [{ sourceItemId, front, back }];
    });
  };

  const importedQuestions = normalizeQuestions();
  const importedFlashcards = normalizeFlashcards();

  const normalizeQuestionGroups = (): Record<string, unknown>[] => {
    if (source.questionGroups === undefined) return [];
    if (!Array.isArray(source.questionGroups)) {
      warnings.push(
        'The questionGroups field must be an array; it was ignored.',
      );
      return [];
    }
    return source.questionGroups.flatMap((rawGroup, index) => {
      if (
        !rawGroup ||
        typeof rawGroup !== 'object' ||
        Array.isArray(rawGroup)
      ) {
        warnings.push(
          `Question group ${index + 1} was skipped because it is not an object.`,
        );
        return [];
      }
      const g = rawGroup as Record<string, unknown>;
      const id =
        typeof g.id === 'string' && g.id.trim()
          ? g.id.trim()
          : `group-${index + 1}`;
      const normalizedGroup: Record<string, unknown> = {
        id,
        label: typeof g.label === 'string' ? g.label : id,
        stem: typeof g.stem === 'string' ? g.stem : '',
        questionIds: Array.isArray(g.questionIds)
          ? g.questionIds.filter(
              (qid): qid is string => typeof qid === 'string',
            )
          : [],
      };
      if (typeof g.answerSource === 'string') {
        normalizedGroup.answerSource = g.answerSource;
      }
      if (
        typeof g.pastBoardExamLabel === 'string' &&
        g.pastBoardExamLabel.trim()
      ) {
        normalizedGroup.pastBoardExamLabel = g.pastBoardExamLabel.trim();
      }
      if (
        g.diagram &&
        typeof g.diagram === 'object' &&
        !Array.isArray(g.diagram)
      ) {
        const d = g.diagram as Record<string, unknown>;
        const svg = typeof d.svg === 'string' ? d.svg.trim() : '';
        if (svg && isSafeInlineSvg(svg)) {
          normalizedGroup.diagram = {
            svg,
            alt: typeof d.alt === 'string' ? d.alt : '',
            ...(typeof d.caption === 'string' ? { caption: d.caption } : {}),
          };
        } else if (svg) {
          warnings.push(
            `Question group "${id}" diagram contains unsafe SVG and was skipped.`,
          );
        }
      }
      if (g.image && typeof g.image === 'object' && !Array.isArray(g.image)) {
        const img = g.image as Record<string, unknown>;
        const assetId =
          typeof img.assetId === 'string' && img.assetId.trim()
            ? img.assetId.trim()
            : undefined;
        const url =
          typeof img.url === 'string' && img.url.trim()
            ? img.url.trim()
            : undefined;
        if (assetId || url) {
          normalizedGroup.image = {
            ...(assetId ? { assetId } : {}),
            url: assetId ? '' : url,
            alt: typeof img.alt === 'string' ? img.alt : '',
            ...(typeof img.caption === 'string'
              ? { caption: img.caption }
              : {}),
          };
        }
      }
      if (g.table && typeof g.table === 'object' && !Array.isArray(g.table)) {
        const tbl = g.table as Record<string, unknown>;
        normalizedGroup.table = {
          headers: Array.isArray(tbl.headers) ? tbl.headers : [],
          rows: Array.isArray(tbl.rows) ? tbl.rows : [],
        };
      }
      return [normalizedGroup];
    });
  };

  const questionGroups = normalizeQuestionGroups() as QuestionGroupSnapshot[];
  const metadata =
    source.metadata &&
    typeof source.metadata === 'object' &&
    !Array.isArray(source.metadata)
      ? (source.metadata as Record<string, unknown>)
      : undefined;

  return {
    document: {
      version: metadata ? 3 : 1,
      title: typeof source.title === 'string' ? source.title : '',
      ...(metadata ? { metadata } : {}),
      blocks,
      ...(questionGroups.length > 0 ? { questionGroups } : {}),
      questions: importedQuestions.map((question) => ({
        id: question.sourceItemId,
        ...(question.groupId ? { groupId: question.groupId } : {}),
        ...(question.order !== undefined ? { order: question.order } : {}),
        type: question.type,
        tags: question.tags,
        prompt: question.prompt,
        diagram: question.diagram,
        choices: question.choices,
        answerKey: question.answerKey,
        ...(question.accepted ? { accepted: question.accepted } : {}),
        ...(question.tol !== undefined ? { tol: question.tol } : {}),
        explanation: question.explanation,
        ...(question.detailedSolution
          ? { detailedSolution: question.detailedSolution }
          : {}),
      })),
      flashcards: importedFlashcards.map((flashcard) => ({
        id: flashcard.sourceItemId,
        front: flashcard.front,
        back: flashcard.back,
      })),
      warnings,
    },
    warnings,
    questionGroups,
    questions: importedQuestions,
    flashcards: importedFlashcards,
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
  estimatedMinutes: number;
  documentObjectKey: string | null;
};

export type PracticeQuestionItem = {
  id: string;
  subjectId: string;
  subjectCode: string;
  sourceLessonId: string | null;
  lessonTitle: string | null;
  type: string;
  prompt: string;
  diagramSvg: string | null;
  tags: string[];
  difficulty: 'easy' | 'medium' | 'hard';
  choices: string[];
  isFreePreview: boolean;
  groupKey: string | null;
  groupOrder: number | null;
  group: QuestionGroupSnapshot | null;
};

export type FlashcardItem = {
  id: string;
  subjectId: string;
  subjectCode: string;
  front: string;
  back: string;
  isFreePreview: boolean;
  sourceLessonId: string | null;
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
        estimatedMinutes: lessons.estimatedMinutes,
      })
      .from(lessons)
      .innerJoin(subjects, eq(lessons.subjectId, subjects.id))
      .where(
        and(eq(subjects.programId, programId), eq(lessons.isPublished, true)),
      )
      .orderBy(asc(subjects.sortOrder), asc(lessons.sortOrder));
  }

  async listProgramQuestions(
    programId: string,
  ): Promise<PracticeQuestionItem[]> {
    const db = this.requireDb();
    const publishedLessonLink = db
      .select({ id: lessonAssessmentItems.id })
      .from(lessonAssessmentItems)
      .innerJoin(lessons, eq(lessonAssessmentItems.lessonId, lessons.id))
      .where(
        and(
          eq(lessonAssessmentItems.questionId, questions.id),
          eq(lessons.isPublished, true),
        ),
      );
    const rows = await db
      .select({
        id: questions.id,
        subjectId: questions.subjectId,
        subjectCode: subjects.code,
        sourceLessonId: questions.sourceLessonId,
        lessonTitle: lessons.title,
        type: questions.type,
        prompt: questions.prompt,
        diagramSvg: questions.diagramSvg,
        tagsJson: questions.tagsJson,
        difficulty: questions.difficulty,
        choicesJson: questions.choicesJson,
        isFreePreview: questions.isFreePreview,
        groupKey: questions.groupKey,
        groupOrder: questions.groupOrder,
        groupJson: questions.groupJson,
      })
      .from(questions)
      .innerJoin(subjects, eq(questions.subjectId, subjects.id))
      .leftJoin(lessons, eq(questions.sourceLessonId, lessons.id))
      .where(
        and(
          eq(subjects.programId, programId),
          isNull(questions.retiredAt),
          or(
            isNull(questions.sourceLessonId),
            eq(lessons.isPublished, true),
            exists(publishedLessonLink),
          ),
        ),
      )
      .orderBy(asc(subjects.sortOrder), asc(questions.id));

    return rows.map((r) => ({
      id: r.id,
      subjectId: r.subjectId,
      subjectCode: r.subjectCode,
      sourceLessonId: r.sourceLessonId ?? null,
      lessonTitle: r.lessonTitle ?? null,
      type: r.type,
      prompt: r.prompt,
      diagramSvg: r.diagramSvg ?? null,
      tags: r.tagsJson ? (JSON.parse(r.tagsJson) as string[]) : [],
      difficulty:
        r.difficulty === 'easy' || r.difficulty === 'hard'
          ? r.difficulty
          : 'medium',
      choices: r.choicesJson ? (JSON.parse(r.choicesJson) as string[]) : [],
      isFreePreview: r.isFreePreview,
      groupKey: r.groupKey ?? null,
      groupOrder: r.groupOrder ?? null,
      group: r.groupJson ?? null,
    }));
  }

  async listProgramFlashcards(programId: string): Promise<FlashcardItem[]> {
    const db = this.requireDb();
    const publishedLessonLink = db
      .select({ id: lessonAssessmentItems.id })
      .from(lessonAssessmentItems)
      .innerJoin(lessons, eq(lessonAssessmentItems.lessonId, lessons.id))
      .where(
        and(
          eq(lessonAssessmentItems.flashcardId, flashcards.id),
          eq(lessonAssessmentItems.itemType, 'flashcard'),
          eq(lessons.isPublished, true),
        ),
      );
    return db
      .select({
        id: flashcards.id,
        subjectId: flashcards.subjectId,
        subjectCode: subjects.code,
        front: flashcards.front,
        back: flashcards.back,
        isFreePreview: flashcards.isFreePreview,
        sourceLessonId: flashcards.sourceLessonId,
      })
      .from(flashcards)
      .innerJoin(subjects, eq(flashcards.subjectId, subjects.id))
      .where(
        and(
          eq(subjects.programId, programId),
          isNull(flashcards.retiredAt),
          exists(publishedLessonLink),
        ),
      )
      .orderBy(asc(subjects.sortOrder), asc(flashcards.sortOrder));
  }

  async listLessonFlashcards(lessonId: string) {
    return this.requireDb()
      .select({
        id: flashcards.id,
        subjectCode: subjects.code,
        front: flashcards.front,
        back: flashcards.back,
        isFreePreview: flashcards.isFreePreview,
        sourceItemId: flashcards.sourceItemId,
      })
      .from(flashcards)
      .innerJoin(
        lessonAssessmentItems,
        and(
          eq(lessonAssessmentItems.flashcardId, flashcards.id),
          eq(lessonAssessmentItems.lessonId, lessonId),
          eq(lessonAssessmentItems.itemType, 'flashcard'),
        ),
      )
      .innerJoin(subjects, eq(flashcards.subjectId, subjects.id))
      .innerJoin(lessons, eq(lessonAssessmentItems.lessonId, lessons.id))
      .where(
        and(
          eq(lessonAssessmentItems.lessonId, lessonId),
          isNull(flashcards.retiredAt),
          eq(lessons.isPublished, true),
        ),
      )
      .orderBy(asc(flashcards.sortOrder));
  }

  async listLessonInlineQuestions(lessonId: string): Promise<
    Array<{
      id: string;
      sourceItemId: string | null;
      type: string;
      prompt: string;
      choices: string[];
    }>
  > {
    const rows = await this.requireDb()
      .select({
        id: questions.id,
        sourceItemId: questions.sourceItemId,
        type: questions.type,
        prompt: questions.prompt,
        choicesJson: questions.choicesJson,
      })
      .from(questions)
      .innerJoin(
        lessonAssessmentItems,
        and(
          eq(lessonAssessmentItems.questionId, questions.id),
          eq(lessonAssessmentItems.lessonId, lessonId),
          eq(lessonAssessmentItems.itemType, 'question'),
        ),
      )
      .innerJoin(lessons, eq(lessonAssessmentItems.lessonId, lessons.id))
      .where(
        and(
          eq(lessonAssessmentItems.lessonId, lessonId),
          eq(lessons.isPublished, true),
          isNull(questions.retiredAt),
        ),
      );
    return rows.map((row) => ({
      id: row.id,
      sourceItemId: row.sourceItemId,
      type: row.type,
      prompt: row.prompt,
      choices: row.choicesJson
        ? (JSON.parse(row.choicesJson) as string[])
        : [],
    }));
  }

  async findQuestionAnswerKey(questionId: string) {
    const db = this.requireDb();
    const publishedLessonLink = db
      .select({ id: lessonAssessmentItems.id })
      .from(lessonAssessmentItems)
      .innerJoin(lessons, eq(lessonAssessmentItems.lessonId, lessons.id))
      .where(
        and(
          eq(lessonAssessmentItems.questionId, questions.id),
          eq(lessons.isPublished, true),
        ),
      );
    const [row] = await db
      .select({
        id: questions.id,
        programId: subjects.programId,
        type: questions.type,
        answerKey: questions.answerKey,
        explanation: questions.explanation,
        diagramSvg: questions.diagramSvg,
        detailedSolutionJson: questions.detailedSolutionJson,
        difficulty: questions.difficulty,
        isFreePreview: questions.isFreePreview,
      })
      .from(questions)
      .innerJoin(subjects, eq(questions.subjectId, subjects.id))
      .leftJoin(lessons, eq(questions.sourceLessonId, lessons.id))
      .where(
        and(
          eq(questions.id, questionId),
          isNull(questions.retiredAt),
          or(
            isNull(questions.sourceLessonId),
            eq(lessons.isPublished, true),
            exists(publishedLessonLink),
          ),
        ),
      )
      .limit(1);
    if (!row) return null;
    return {
      ...row,
      difficulty:
        row.difficulty === 'easy' || row.difficulty === 'hard'
          ? row.difficulty
          : ('medium' as const),
      detailedSolution: parseDetailedSolutionJson(row.detailedSolutionJson),
    };
  }

  async findLessonPracticeSet(lessonId: string): Promise<{
    lessonId: string;
    lessonTitle: string;
    subjectId: string;
    subjectCode: string;
    programId: string;
    isFreePreview: boolean;
    questions: Array<{
      id: string;
      sourceLessonId: string | null;
      sourceItemId: string | null;
      groupKey: string | null;
      groupOrder: number | null;
      group: QuestionGroupSnapshot | null;
      type: string;
      difficulty: 'easy' | 'medium' | 'hard';
      tags: string[];
      prompt: string;
      diagramSvg: string | null;
      choices: string[];
      answerKey: string;
      explanation: string;
      detailedSolution: ReturnType<typeof parseDetailedSolutionJson>;
    }>;
  } | null> {
    const db = this.requireDb();
    const [lesson] = await db
      .select({
        id: lessons.id,
        title: lessons.title,
        subjectId: lessons.subjectId,
        subjectCode: subjects.code,
        programId: subjects.programId,
        isFreePreview: lessons.isFreePreview,
        isPublished: lessons.isPublished,
      })
      .from(lessons)
      .innerJoin(subjects, eq(lessons.subjectId, subjects.id))
      .where(
        and(eq(lessons.id, lessonId), eq(lessons.isPublished, true)),
      )
      .limit(1);
    if (!lesson) return null;

    const lessonRows = await db
      .select({
        id: questions.id,
        sourceLessonId: questions.sourceLessonId,
        sourceItemId: questions.sourceItemId,
        groupKey: questions.groupKey,
        groupOrder: questions.groupOrder,
        groupJson: questions.groupJson,
        type: questions.type,
        difficulty: questions.difficulty,
        tagsJson: questions.tagsJson,
        prompt: questions.prompt,
        diagramSvg: questions.diagramSvg,
        choicesJson: questions.choicesJson,
        answerKey: questions.answerKey,
        explanation: questions.explanation,
        detailedSolutionJson: questions.detailedSolutionJson,
      })
      .from(questions)
      .innerJoin(
        lessonAssessmentItems,
        and(
          eq(lessonAssessmentItems.questionId, questions.id),
          eq(lessonAssessmentItems.lessonId, lessonId),
          eq(lessonAssessmentItems.itemType, 'question'),
        ),
      )
      .where(
        and(
          eq(lessonAssessmentItems.lessonId, lessonId),
          isNull(questions.retiredAt),
        ),
      );

    const tierOrder: Array<'easy' | 'medium' | 'hard'> = [
      'easy',
      'medium',
      'hard',
    ];
    const candidateUnits = groupQuestionRowsByProblem(lessonRows).slice(
      0,
      6,
    );
    // Assign balanced easy/medium/hard tiers when source questions lack explicit spread
    const normalizedQuestions = candidateUnits.flat().map((row, idx) => {
      const rawDifficulty =
        row.difficulty === 'easy' || row.difficulty === 'hard'
          ? row.difficulty
          : row.difficulty === 'medium'
            ? 'medium'
            : tierOrder[idx % 3];
      return {
        id: row.id,
        sourceLessonId: row.sourceLessonId,
        sourceItemId: row.sourceItemId,
        groupKey: row.groupKey,
        groupOrder: row.groupOrder,
        group: row.groupJson,
        type: row.type,
        difficulty: rawDifficulty,
        tags: row.tagsJson ? (JSON.parse(row.tagsJson) as string[]) : [],
        prompt: row.prompt,
        diagramSvg: row.diagramSvg ?? null,
        choices: parseChoicesJson(row.choicesJson),
        answerKey: row.answerKey,
        explanation: row.explanation,
        detailedSolution: parseDetailedSolutionJson(row.detailedSolutionJson),
      };
    });

    // Ensure at least one easy, medium, and hard label when 3+ questions exist
    if (normalizedQuestions.length >= 3) {
      const present = new Set(normalizedQuestions.map((q) => q.difficulty));
      if (present.size < 3) {
        normalizedQuestions.forEach((q, idx) => {
          q.difficulty = tierOrder[idx % 3];
        });
      }
    }

    const rank: Record<'easy' | 'medium' | 'hard', number> = {
      easy: 0,
      medium: 1,
      hard: 2,
    };
    normalizedQuestions.sort((a, b) => rank[a.difficulty] - rank[b.difficulty]);

    return {
      lessonId: lesson.id,
      lessonTitle: lesson.title,
      subjectId: lesson.subjectId,
      subjectCode: lesson.subjectCode,
      programId: lesson.programId,
      isFreePreview: lesson.isFreePreview,
      questions: normalizedQuestions,
    };
  }

  async listExamCandidateQuestions(programId: string) {
    const db = this.requireDb();
    const publishedLessonLink = db
      .select({ id: lessonAssessmentItems.id })
      .from(lessonAssessmentItems)
      .innerJoin(lessons, eq(lessonAssessmentItems.lessonId, lessons.id))
      .where(
        and(
          eq(lessonAssessmentItems.questionId, questions.id),
          eq(lessons.isPublished, true),
        ),
      );
    return db
      .select({
        id: questions.id,
        version: questions.version,
        subjectCode: subjects.code,
        type: questions.type,
        prompt: questions.prompt,
        diagramSvg: questions.diagramSvg,
        choicesJson: questions.choicesJson,
        answerKey: questions.answerKey,
        explanation: questions.explanation,
        detailedSolutionJson: questions.detailedSolutionJson,
      })
      .from(questions)
      .innerJoin(subjects, eq(questions.subjectId, subjects.id))
      .leftJoin(lessons, eq(questions.sourceLessonId, lessons.id))
      .where(
        and(
          eq(subjects.programId, programId),
          isNull(questions.retiredAt),
          or(
            isNull(questions.sourceLessonId),
            eq(lessons.isPublished, true),
            exists(publishedLessonLink),
          ),
        ),
      )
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
            isPublished: lessons.isPublished,
            isFreePreview: lessons.isFreePreview,
            estimatedMinutes: lessons.estimatedMinutes,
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
    const db = this.requireDb();
    const subjectCode = await this.requireSubjectCode(dto.subjectId);
    let sortOrder = dto.sortOrder;
    if (sortOrder === undefined) {
      const existing = await db
        .select({ sortOrder: lessons.sortOrder })
        .from(lessons)
        .where(eq(lessons.subjectId, dto.subjectId));
      sortOrder =
        existing.reduce(
          (maxSortOrder, item) => Math.max(maxSortOrder, item.sortOrder),
          -1,
        ) + 1;
    }
    const [created] = await db
      .insert(lessons)
      .values({
        subjectId: dto.subjectId,
        title: dto.title.trim(),
        summary: dto.summary.trim(),
        bodyMarkdown: dto.bodyMarkdown.trim(),
        isFreePreview: dto.isFreePreview ?? false,
        estimatedMinutes: dto.estimatedMinutes ?? 20,
        sortOrder,
      })
      .returning();

    return {
      id: created.id,
      subjectId: created.subjectId,
      subjectCode,
      title: created.title,
      summary: created.summary,
      bodyMarkdown: created.bodyMarkdown,
      isPublished: created.isPublished,
      isFreePreview: created.isFreePreview,
      estimatedMinutes: created.estimatedMinutes,
      sortOrder: created.sortOrder,
      materials: [],
    };
  }

  async reorderTopicLessons(
    subjectId: string,
    lessonIds: string[],
    userId: string,
  ): Promise<void> {
    const db = this.requireDb();
    await db.transaction(async (tx) => {
      const [subject] = await tx
        .select({ id: subjects.id })
        .from(subjects)
        .where(eq(subjects.id, subjectId))
        .for('update');
      if (!subject) throw new NotFoundException('Topic not found');

      const topicLessons = await tx
        .select({ id: lessons.id, sortOrder: lessons.sortOrder })
        .from(lessons)
        .where(eq(lessons.subjectId, subjectId))
        .orderBy(asc(lessons.sortOrder), asc(lessons.id))
        .for('update');
      const requestedIds = new Set(lessonIds);
      if (
        lessonIds.length !== topicLessons.length ||
        requestedIds.size !== lessonIds.length ||
        topicLessons.some((lesson) => !requestedIds.has(lesson.id))
      ) {
        throw new ConflictException(
          'The Topic lessons changed. Refresh and try reordering again.',
        );
      }

      const drafts = await tx
        .select({
          lessonId: lessonDrafts.lessonId,
          sortOrder: lessonDrafts.sortOrder,
        })
        .from(lessonDrafts)
        .where(inArray(lessonDrafts.lessonId, lessonIds))
        .for('update');
      const draftSortOrders = new Map(
        drafts.map((draft) => [draft.lessonId, draft.sortOrder]),
      );
      const lessonSortOrders = new Map(
        topicLessons.map((lesson) => [lesson.id, lesson.sortOrder]),
      );
      const changedLessonIds = lessonIds.filter(
        (lessonId, sortOrder) =>
          lessonSortOrders.get(lessonId) !== sortOrder ||
          (draftSortOrders.has(lessonId) &&
            draftSortOrders.get(lessonId) !== sortOrder),
      );
      if (changedLessonIds.length === 0) return;

      const activeEditorLocks = await tx
        .select({ lessonId: lessonEditorLocks.lessonId })
        .from(lessonEditorLocks)
        .where(
          and(
            inArray(lessonEditorLocks.lessonId, changedLessonIds),
            gt(lessonEditorLocks.expiresAt, new Date()),
          ),
        );
      if (activeEditorLocks.length > 0) {
        throw new ConflictException(
          'Close active lesson editors before reordering these lessons.',
        );
      }

      for (const [sortOrder, lessonId] of lessonIds.entries()) {
        if (lessonSortOrders.get(lessonId) !== sortOrder) {
          await tx
            .update(lessons)
            .set({ sortOrder })
            .where(
              and(eq(lessons.id, lessonId), eq(lessons.subjectId, subjectId)),
            );
        }
        if (draftSortOrders.has(lessonId) && draftSortOrders.get(lessonId) !== sortOrder) {
          await tx
            .update(lessonDrafts)
            .set({
              sortOrder,
              updatedBy: userId,
              version: sql`${lessonDrafts.version} + 1`,
              updatedAt: new Date(),
            })
            .where(eq(lessonDrafts.lessonId, lessonId));
        }
      }
    });
  }

  async updateLesson(lessonId: string, dto: UpdateLessonDto): Promise<void> {
    const db = this.requireDb();
    const patch = {
      title: dto.title.trim(),
      summary: dto.summary.trim(),
      bodyMarkdown: dto.bodyMarkdown.trim(),
      ...(dto.estimatedMinutes !== undefined
        ? { estimatedMinutes: dto.estimatedMinutes }
        : {}),
      ...(dto.subjectId !== undefined ? { subjectId: dto.subjectId } : {}),
      ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
    };

    if (dto.subjectId === undefined) {
      const updated = await db
        .update(lessons)
        .set(patch)
        .where(eq(lessons.id, lessonId))
        .returning({ id: lessons.id });

      if (updated.length === 0) {
        throw new NotFoundException('Lesson not found');
      }
      return;
    }

    await this.requireSubjectCode(dto.subjectId);
    await db.transaction(async (tx) => {
      const updated = await tx
        .update(lessons)
        .set(patch)
        .where(eq(lessons.id, lessonId))
        .returning({ id: lessons.id });

      if (updated.length === 0) {
        throw new NotFoundException('Lesson not found');
      }

      await tx
        .update(questions)
        .set({ subjectId: dto.subjectId! })
        .where(eq(questions.sourceLessonId, lessonId));
      await tx
        .update(flashcards)
        .set({ subjectId: dto.subjectId! })
        .where(eq(flashcards.sourceLessonId, lessonId));
    });
  }

  async importEmbeddedLessonDocument(
    lessonId: string,
    dto: ImportEmbeddedLessonDocumentDto,
  ): Promise<EmbeddedLessonDocumentImportDto> {
    const db = this.requireDb();
    const lesson = await db
      .select({
        id: lessons.id,
        subjectId: lessons.subjectId,
        isFreePreview: lessons.isFreePreview,
        documentObjectKey: lessons.documentObjectKey,
      })
      .from(lessons)
      .where(eq(lessons.id, lessonId))
      .limit(1);
    if (!lesson[0]) throw new NotFoundException('Lesson not found');

    const normalized = normalizeEmbeddedLessonDocument(dto.document);
    const previousObjectKey = lesson[0].documentObjectKey;
    const objectKey = `lesson-documents/${lessonId}/${randomUUID()}.json`;
    try {
      await this.storage.putTextObject(
        objectKey,
        JSON.stringify(normalized.document),
        'application/json',
      );
    } catch {
      throw new ServiceUnavailableException(
        'Unable to store the embedded lesson document in object storage',
      );
    }

    try {
      const groupById = new Map(
        normalized.questionGroups.map((g) => [g.id, g]),
      );
      await db.transaction(async (tx) => {
        for (const question of normalized.questions) {
          const groupJson = question.groupId
            ? (groupById.get(question.groupId) ?? null)
            : null;
          await tx
            .insert(questions)
            .values({
              subjectId: lesson[0].subjectId,
              type: question.type,
              prompt: question.prompt,
              diagramSvg: question.diagram || null,
              tagsJson:
                question.tags.length > 0 ? JSON.stringify(question.tags) : null,
              choicesJson:
                question.type === 'mcq'
                  ? JSON.stringify(question.choices)
                  : null,
              answerKey: question.answerKey,
              explanation: question.explanation,
              detailedSolutionJson: question.detailedSolution
                ? JSON.stringify(question.detailedSolution)
                : null,
              groupKey: question.groupId ?? null,
              groupOrder: question.order ?? null,
              groupJson,
              isFreePreview: lesson[0].isFreePreview,
              sourceLessonId: lessonId,
              sourceItemId: question.sourceItemId,
            })
            .onConflictDoUpdate({
              target: [questions.sourceLessonId, questions.sourceItemId],
              set: {
                subjectId: sql`excluded.subject_id`,
                type: sql`excluded.type`,
                prompt: sql`excluded.prompt`,
                diagramSvg: sql`excluded.diagram_svg`,
                tagsJson: sql`excluded.tags_json`,
                choicesJson: sql`excluded.choices_json`,
                answerKey: sql`excluded.answer_key`,
                explanation: sql`excluded.explanation`,
                detailedSolutionJson: sql`excluded.detailed_solution_json`,
                groupKey: sql`excluded.group_key`,
                groupOrder: sql`excluded.group_order`,
                groupJson: sql`excluded.group_json`,
                isFreePreview: sql`excluded.is_free_preview`,
                version: sql`${questions.version} + CASE WHEN
                  ${questions.subjectId} IS DISTINCT FROM excluded.subject_id OR
                  ${questions.type} IS DISTINCT FROM excluded.type OR
                  ${questions.prompt} IS DISTINCT FROM excluded.prompt OR
                  ${questions.diagramSvg} IS DISTINCT FROM excluded.diagram_svg OR
                  ${questions.tagsJson} IS DISTINCT FROM excluded.tags_json OR
                  ${questions.choicesJson} IS DISTINCT FROM excluded.choices_json OR
                  ${questions.answerKey} IS DISTINCT FROM excluded.answer_key OR
                  ${questions.explanation} IS DISTINCT FROM excluded.explanation OR
                  ${questions.detailedSolutionJson} IS DISTINCT FROM excluded.detailed_solution_json OR
                  ${questions.groupKey} IS DISTINCT FROM excluded.group_key OR
                  ${questions.groupOrder} IS DISTINCT FROM excluded.group_order OR
                  ${questions.groupJson} IS DISTINCT FROM excluded.group_json OR
                  ${questions.isFreePreview} IS DISTINCT FROM excluded.is_free_preview
                  THEN 1 ELSE 0 END`,
              },
            });
        }

        for (const [sortOrder, flashcard] of normalized.flashcards.entries()) {
          await tx
            .insert(flashcards)
            .values({
              subjectId: lesson[0].subjectId,
              front: flashcard.front,
              back: flashcard.back,
              isFreePreview: lesson[0].isFreePreview,
              sortOrder,
              sourceLessonId: lessonId,
              sourceItemId: flashcard.sourceItemId,
            })
            .onConflictDoUpdate({
              target: [flashcards.sourceLessonId, flashcards.sourceItemId],
              set: {
                subjectId: sql`excluded.subject_id`,
                front: sql`excluded.front`,
                back: sql`excluded.back`,
                isFreePreview: sql`excluded.is_free_preview`,
                sortOrder: sql`excluded.sort_order`,
              },
            });
        }

        const updatedLesson = await tx
          .update(lessons)
          .set({ documentObjectKey: objectKey })
          .where(eq(lessons.id, lessonId))
          .returning({ id: lessons.id });
        if (updatedLesson.length === 0) {
          throw new NotFoundException('Lesson not found');
        }
      });
    } catch (error) {
      try {
        await this.storage.deleteObject(objectKey);
      } catch {
        throw new ServiceUnavailableException(
          'Import failed and the temporary lesson document could not be removed from object storage',
        );
      }
      throw error;
    }

    const warnings = [...normalized.warnings];
    if (previousObjectKey) {
      try {
        await this.storage.deleteObject(previousObjectKey);
      } catch {
        warnings.push(
          'The previous lesson document could not be removed from object storage.',
        );
      }
    }

    return {
      objectKey,
      warnings,
      questionCount: normalized.questions.length,
      flashcardCount: normalized.flashcards.length,
    };
  }

  async previewEmbeddedLessonDocument(
    lessonId: string,
    dto: ImportEmbeddedLessonDocumentDto,
  ): Promise<EmbeddedLessonDocumentPreviewDto> {
    const lesson = await this.requireDb()
      .select({ id: lessons.id })
      .from(lessons)
      .where(eq(lessons.id, lessonId))
      .limit(1);
    if (!lesson[0]) throw new NotFoundException('Lesson not found');

    const normalized = normalizeEmbeddedLessonDocument(dto.document);
    return {
      document: normalized.document,
      warnings: normalized.warnings,
      questionCount: normalized.questions.length,
      flashcardCount: normalized.flashcards.length,
    };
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
      throw new ServiceUnavailableException(
        'Embedded lesson document is unreadable',
      );
    }
  }

  async streamLessonAsset(
    lessonId: string,
    assetId: string,
    range?: string,
    draftPreview = false,
  ) {
    if (range && !/^bytes=\d+-\d*$|^bytes=-\d+$/.test(range)) {
      throw new BadRequestException('Only a single byte range is supported.');
    }
    const [asset] = await this.requireDb()
      .select({
        objectKey: lessonAssets.objectKey,
        contentType: lessonAssets.contentType,
        contentLength: lessonAssets.contentLength,
        assetPublished: lessonAssets.isPublished,
        lessonPublished: lessons.isPublished,
        documentObjectKey: lessons.documentObjectKey,
        draftDocumentObjectKey: lessonDrafts.documentObjectKey,
      })
      .from(lessonAssets)
      .innerJoin(lessons, eq(lessonAssets.lessonId, lessons.id))
      .leftJoin(lessonDrafts, eq(lessonDrafts.lessonId, lessons.id))
      .where(
        and(
          eq(lessonAssets.id, assetId),
          eq(lessonAssets.lessonId, lessonId),
        ),
      )
      .limit(1);
    if (
      !asset ||
      (!draftPreview && (!asset.assetPublished || !asset.lessonPublished))
    ) {
      throw new NotFoundException('Lesson media not found');
    }

    const documentObjectKey = draftPreview
      ? asset?.draftDocumentObjectKey
      : asset?.documentObjectKey;
    if (!asset || !documentObjectKey) {
      throw new NotFoundException('Lesson media not found');
    }

    let document: Record<string, unknown>;
    try {
      document = JSON.parse(
        await this.storage.getTextObject(documentObjectKey),
      ) as Record<string, unknown>;
    } catch {
      throw new ServiceUnavailableException(
        'The published lesson document is unreadable',
      );
    }
    const referencedInBlocks = (
      Array.isArray(document.blocks) ? document.blocks : []
    ).some((raw) => {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
      const block = raw as Record<string, unknown>;
      return block.assetId === assetId || block.captionsAssetId === assetId;
    });
    const referencedInGroups = (
      Array.isArray(document.questionGroups) ? document.questionGroups : []
    ).some((raw) => {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
      const group = raw as Record<string, unknown>;
      const img = group.image as Record<string, unknown> | undefined;
      return img?.assetId === assetId;
    });
    if (!referencedInBlocks && !referencedInGroups) {
      throw new NotFoundException('Lesson media not found');
    }

    const stream = await this.storage.getObjectStream(asset.objectKey, range);
    return {
      body: stream.body,
      statusCode: range ? 206 : 200,
      contentType: stream.contentType ?? asset.contentType,
      contentLength: stream.contentLength ?? asset.contentLength,
      contentRange: stream.contentRange,
    };
  }

  async findAccessibleLesson(
    lessonId: string,
    _userId?: string,
  ): Promise<{
    id: string;
    isFreePreview: boolean;
    programId: string;
    unlocked?: boolean;
  } | null> {
    const rows = await this.requireDb()
      .select({
        id: lessons.id,
        isFreePreview: lessons.isFreePreview,
        programId: subjects.programId,
      })
      .from(lessons)
      .innerJoin(subjects, eq(lessons.subjectId, subjects.id))
      .where(
        and(eq(lessons.id, lessonId), eq(lessons.isPublished, true)),
      )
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
    if (
      !type ||
      !contentType ||
      !metadata.contentLength ||
      metadata.contentLength > MAX_LESSON_MATERIAL_CONTENT_LENGTH
    ) {
      throw new BadRequestException('Uploaded lesson material is invalid');
    }
    const policy = getUploadPolicy(type, contentType);
    if (!policy || !dto.objectKey.endsWith(`.${policy.extension}`)) {
      throw new BadRequestException(
        'Uploaded lesson material type does not match',
      );
    }
    if (
      type === 'image' &&
      !matchesImageSignature(
        contentType,
        await this.storage.getObjectPrefix(dto.objectKey),
      )
    ) {
      throw new BadRequestException(
        'Uploaded lesson material is not a valid image',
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
    const [lessonRow] = await this.requireDb()
      .select({
        documentObjectKey: lessons.documentObjectKey,
        draftDocumentObjectKey: lessonDrafts.documentObjectKey,
      })
      .from(lessons)
      .leftJoin(lessonDrafts, eq(lessonDrafts.lessonId, lessons.id))
      .where(eq(lessons.id, lessonId))
      .limit(1);
    if (!lessonRow) {
      throw new NotFoundException('Lesson not found');
    }

    const materialRows = await this.requireDb()
      .select({ objectKey: lessonMaterials.objectKey })
      .from(lessonMaterials)
      .where(eq(lessonMaterials.lessonId, lessonId));
    const assetRows = await this.requireDb()
      .select({ objectKey: lessonAssets.objectKey })
      .from(lessonAssets)
      .where(eq(lessonAssets.lessonId, lessonId));
    for (const material of materialRows) {
      if (material.objectKey)
        await this.storage.deleteObject(material.objectKey);
    }
    if (lessonRow.documentObjectKey) {
      await this.storage.deleteObject(lessonRow.documentObjectKey);
    }
    if (lessonRow.draftDocumentObjectKey) {
      await this.storage.deleteObject(lessonRow.draftDocumentObjectKey);
    }
    for (const asset of assetRows) {
      await this.storage.deleteObject(asset.objectKey);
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
    const normalizedDetailedSolution = normalizeDetailedSolution(
      dto.detailedSolution,
    );
    const [created] = await this.requireDb()
      .insert(questions)
      .values({
        subjectId: dto.subjectId,
        type: dto.type,
        prompt: dto.prompt.trim(),
        choicesJson: dto.type === 'mcq' ? JSON.stringify(cleanChoices) : null,
        answerKey: dto.answerKey.trim(),
        explanation: dto.explanation.trim(),
        detailedSolutionJson: normalizedDetailedSolution
          ? JSON.stringify(normalizedDetailedSolution)
          : null,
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
      detailedSolution: normalizedDetailedSolution,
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

  async getProgramContentCounts(): Promise<
    Record<
      string,
      { lessonsTotal: number; questionsTotal: number; flashcardsTotal: number }
    >
  > {
    const db = this.requireDb();
    const [lessonRows, questionRows, flashcardRows] = await Promise.all([
      db
        .select({ programId: subjects.programId })
        .from(lessons)
        .innerJoin(subjects, eq(lessons.subjectId, subjects.id)),
      db
        .select({ programId: subjects.programId })
        .from(questions)
        .innerJoin(subjects, eq(questions.subjectId, subjects.id)),
      db
        .select({ programId: subjects.programId })
        .from(flashcards)
        .innerJoin(subjects, eq(flashcards.subjectId, subjects.id)),
    ]);

    const result: Record<
      string,
      { lessonsTotal: number; questionsTotal: number; flashcardsTotal: number }
    > = {};
    const ensure = (programId: string) => {
      if (!result[programId]) {
        result[programId] = {
          lessonsTotal: 0,
          questionsTotal: 0,
          flashcardsTotal: 0,
        };
      }
      return result[programId];
    };

    for (const row of lessonRows) ensure(row.programId).lessonsTotal += 1;
    for (const row of questionRows) ensure(row.programId).questionsTotal += 1;
    for (const row of flashcardRows) ensure(row.programId).flashcardsTotal += 1;

    return result;
  }
}
