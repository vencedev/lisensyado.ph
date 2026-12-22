import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsBoolean,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { DetailedSolutionDto } from '../content/content.dto.js';

export const MAX_PRACTICE_QUESTIONS = 50;
export const PRACTICE_SOURCE_TYPES = [
  'topic',
  'lesson',
  'diagnostic',
  'random',
] as const;
export type PracticeSourceType = (typeof PRACTICE_SOURCE_TYPES)[number];
export const PRACTICE_AVAILABILITY_SOURCE_TYPES = ['topic', 'lesson'] as const;
export type PracticeAvailabilitySourceType =
  (typeof PRACTICE_AVAILABILITY_SOURCE_TYPES)[number];
export const PRACTICE_START_SOURCE_TYPES = [
  'topic',
  'lesson',
  'random',
] as const;
export type PracticeStartSourceType =
  (typeof PRACTICE_START_SOURCE_TYPES)[number];

export class StartDiagnosticAttemptDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  programId!: string;

  @ApiProperty({ type: [String], format: 'uuid', minItems: 3, maxItems: 3 })
  @IsArray()
  @ArrayMinSize(3)
  @ArrayMaxSize(3)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  topicIds!: string[];
}

export class DiagnosticTopicPerformanceDto {
  @ApiProperty()
  subjectCode!: string;

  @ApiProperty()
  correct!: number;

  @ApiProperty()
  total!: number;

  @ApiProperty()
  accuracyPct!: number;
}

export class LatestDiagnosticPerformanceDto {
  @ApiProperty({ format: 'uuid' })
  attemptId!: string;

  @ApiProperty()
  scorePercentage!: number;

  @ApiProperty()
  questionCount!: number;

  @ApiProperty({ type: [DiagnosticTopicPerformanceDto] })
  topics!: DiagnosticTopicPerformanceDto[];
}

export class PracticeAvailabilityDto {
  @ApiProperty({ enum: PRACTICE_AVAILABILITY_SOURCE_TYPES })
  sourceType!: PracticeAvailabilitySourceType;

  @ApiProperty({ format: 'uuid' })
  sourceId!: string;

  @ApiProperty()
  sourceTitle!: string;

  @ApiProperty()
  availableCount!: number;

  @ApiProperty()
  maxSelectableCount!: number;

  @ApiProperty()
  defaultCount!: number;
}

export class StartPracticeAttemptDto {
  @ApiProperty({ enum: PRACTICE_START_SOURCE_TYPES })
  @IsIn(PRACTICE_START_SOURCE_TYPES)
  sourceType!: PracticeStartSourceType;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  sourceId!: string;

  @ApiProperty({ minimum: 1, maximum: MAX_PRACTICE_QUESTIONS })
  @IsInt()
  @Min(1)
  @Max(MAX_PRACTICE_QUESTIONS)
  questionCount!: number;

  @ApiPropertyOptional({ type: [String], format: 'uuid', maxItems: MAX_PRACTICE_QUESTIONS })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_PRACTICE_QUESTIONS)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  questionIds?: string[];

  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  sourceTitle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  timed?: boolean;

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  durationSeconds?: number;
}

export class SavePracticeAttemptAnswerDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  questionId!: string;

  @ApiProperty({ maxLength: 500 })
  @IsString()
  @MaxLength(500)
  answer!: string;
}

export class PracticeAttemptQuestionDto {
  @ApiProperty({ format: 'uuid' })
  questionId!: string;

  @ApiProperty()
  subjectCode!: string;

  @ApiProperty({ enum: ['mcq', 'numerical'] })
  type!: string;

  @ApiProperty()
  prompt!: string;

  @ApiProperty({ type: String, nullable: true })
  diagramSvg!: string | null;

  @ApiProperty({ type: [String] })
  choices!: string[];

  @ApiPropertyOptional({ type: String, nullable: true })
  selectedAnswer?: string | null;

  @ApiPropertyOptional({ type: Boolean, nullable: true })
  isCorrect?: boolean | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  correctAnswer?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  explanation?: string | null;

  @ApiPropertyOptional({ type: DetailedSolutionDto, nullable: true })
  detailedSolution?: DetailedSolutionDto | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  groupId?: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  groupOrder?: number | null;

  @ApiPropertyOptional({ type: Object, nullable: true })
  group?: {
    id: string;
    label: string;
    answerSource?: string;
    stem: string;
    diagram?: { svg: string; alt: string; caption?: string };
    image?: { url: string; alt: string; caption?: string };
    table?: { headers: unknown[]; rows: unknown[][] };
  } | null;
}

export class PracticeAttemptDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  programId!: string;

  @ApiProperty({ enum: PRACTICE_SOURCE_TYPES })
  sourceType!: PracticeSourceType;

  @ApiProperty({ format: 'uuid' })
  sourceId!: string;

  @ApiProperty()
  sourceTitle!: string;

  @ApiProperty()
  requestedQuestionCount!: number;

  @ApiProperty()
  questionCount!: number;

  @ApiProperty({ enum: ['in_progress', 'submitted', 'abandoned'] })
  status!: 'in_progress' | 'submitted' | 'abandoned';

  @ApiProperty({ type: Number, nullable: true })
  correctCount!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  scorePercentage!: number | null;

  @ApiProperty()
  timed!: boolean;

  @ApiProperty({ type: Number, nullable: true })
  durationSeconds!: number | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  expiresAt!: string | null;

  @ApiProperty({ format: 'date-time' })
  startedAt!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  submittedAt!: string | null;

  @ApiProperty({ type: [PracticeAttemptQuestionDto] })
  questions!: PracticeAttemptQuestionDto[];
}

export class PracticeAttemptSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  sourceTitle!: string;

  @ApiProperty()
  questionCount!: number;

  @ApiProperty({ enum: ['in_progress', 'submitted', 'abandoned'] })
  status!: 'in_progress' | 'submitted' | 'abandoned';

  @ApiProperty({ type: Number, nullable: true })
  correctCount!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  scorePercentage!: number | null;

  @ApiProperty()
  timed!: boolean;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  expiresAt!: string | null;

  @ApiProperty({ format: 'date-time' })
  startedAt!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  submittedAt!: string | null;
}

export class PracticeAttemptAnswerInputDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  questionId!: string;

  @ApiProperty()
  @IsString()
  answer!: string;
}

export class SubmitPracticeAttemptDto {
  @ApiProperty({ type: [PracticeAttemptAnswerInputDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PracticeAttemptAnswerInputDto)
  answers!: PracticeAttemptAnswerInputDto[];
}
