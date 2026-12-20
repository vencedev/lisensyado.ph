import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { DetailedSolutionDto } from '../content/content.dto.js';

export const MAX_PRACTICE_QUESTIONS = 50;
export const PRACTICE_SOURCE_TYPES = ['topic', 'lesson', 'diagnostic'] as const;
export type PracticeSourceType = (typeof PRACTICE_SOURCE_TYPES)[number];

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
  @ApiProperty({ enum: PRACTICE_SOURCE_TYPES })
  sourceType!: PracticeSourceType;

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
  @ApiProperty({ enum: PRACTICE_SOURCE_TYPES })
  @IsIn(PRACTICE_SOURCE_TYPES)
  sourceType!: PracticeSourceType;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  sourceId!: string;

  @ApiProperty({ minimum: 1, maximum: MAX_PRACTICE_QUESTIONS })
  @IsInt()
  @Min(1)
  @Max(MAX_PRACTICE_QUESTIONS)
  questionCount!: number;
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

  @ApiProperty({ format: 'date-time' })
  startedAt!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  submittedAt!: string | null;

  @ApiProperty({ type: [PracticeAttemptQuestionDto] })
  questions!: PracticeAttemptQuestionDto[];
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
