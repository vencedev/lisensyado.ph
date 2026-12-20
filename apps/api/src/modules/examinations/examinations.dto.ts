import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsUUID } from 'class-validator';
import { DetailedSolutionDto } from '../content/content.dto.js';

import { EXAM_TYPES, type ExamType } from './examinations.constants.js';

export class ExamSummaryDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty()
  description!: string;

  @ApiProperty()
  durationMinutes!: number;

  @ApiProperty({ enum: EXAM_TYPES })
  examType!: ExamType;

  @ApiProperty()
  isFreePreview!: boolean;
}

export class SubjectScoreDto {
  @ApiProperty()
  subjectCode!: string;

  @ApiProperty()
  correct!: number;

  @ApiProperty()
  total!: number;
}

export class ExamAttemptSummaryDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  examId!: string;

  @ApiProperty()
  examTitle!: string;

  @ApiProperty({ enum: ['in_progress', 'submitted', 'expired'] })
  status!: string;

  @ApiProperty()
  startedAt!: string;

  @ApiProperty()
  expiresAt!: string;

  @ApiProperty({ type: String, nullable: true })
  submittedAt!: string | null;

  @ApiProperty({ type: Number, nullable: true })
  score!: number | null;

  @ApiProperty()
  totalItems!: number;
}

export class ProgramExamsDto {
  @ApiProperty({ type: [ExamSummaryDto] })
  exams!: ExamSummaryDto[];

  @ApiProperty({ type: [ExamAttemptSummaryDto] })
  recentAttempts!: ExamAttemptSummaryDto[];
}

export class ExamAttemptItemDto {
  @ApiProperty()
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

  @ApiProperty({ type: String, nullable: true })
  selectedAnswer!: string | null;

  @ApiProperty({ type: Boolean, nullable: true })
  isCorrect!: boolean | null;

  @ApiProperty({ type: String, nullable: true })
  correctAnswer!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  explanation?: string | null;

  @ApiPropertyOptional({ type: DetailedSolutionDto, nullable: true })
  detailedSolution?: DetailedSolutionDto | null;
}

export class ExamAttemptDetailDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  examId!: string;

  @ApiProperty()
  examTitle!: string;

  @ApiProperty({ enum: ['in_progress', 'submitted', 'expired'] })
  status!: string;

  @ApiProperty()
  startedAt!: string;

  @ApiProperty()
  expiresAt!: string;

  @ApiProperty({ type: String, nullable: true })
  submittedAt!: string | null;

  @ApiProperty({ type: Number, nullable: true })
  score!: number | null;

  @ApiProperty()
  totalItems!: number;

  @ApiProperty({ type: [SubjectScoreDto] })
  subjectBreakdown!: SubjectScoreDto[];

  @ApiProperty({ type: [ExamAttemptItemDto] })
  items!: ExamAttemptItemDto[];
}

export class SaveExamAnswerDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  questionId!: string;

  @ApiProperty()
  @IsString()
  answer!: string;
}

export class DiagnosticSubjectResultDto {
  @ApiProperty()
  subjectCode!: string;

  @ApiProperty()
  correct!: number;

  @ApiProperty()
  total!: number;

  @ApiProperty()
  accuracyPct!: number;

  @ApiProperty({
    enum: ['not_enough_data', 'needs_review', 'developing', 'strong'],
  })
  band!: 'not_enough_data' | 'needs_review' | 'developing' | 'strong';
}

export class DiagnosticPreviousAttemptDto {
  @ApiProperty({ format: 'uuid' })
  attemptId!: string;

  @ApiProperty({ type: Number, nullable: true })
  score!: number | null;

  @ApiProperty()
  totalItems!: number;

  @ApiProperty()
  accuracyPct!: number;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  submittedAt!: string | null;
}

export class ExamDiagnosticDto {
  @ApiProperty({ format: 'uuid' })
  attemptId!: string;

  @ApiProperty({ format: 'uuid' })
  examId!: string;

  @ApiProperty()
  examTitle!: string;

  @ApiProperty({ enum: EXAM_TYPES })
  examType!: ExamType;

  @ApiProperty()
  scoringVersion!: string;

  @ApiProperty()
  disclaimer!: string;

  @ApiProperty({ type: Number, nullable: true })
  score!: number | null;

  @ApiProperty()
  totalItems!: number;

  @ApiProperty()
  accuracyPct!: number;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  submittedAt!: string | null;

  @ApiProperty({ type: [DiagnosticSubjectResultDto] })
  subjects!: DiagnosticSubjectResultDto[];

  @ApiProperty({ type: [DiagnosticPreviousAttemptDto] })
  previousAttempts!: DiagnosticPreviousAttemptDto[];
}

export class ReadinessStatusDto {
  @ApiProperty({ format: 'uuid' })
  programId!: string;

  @ApiProperty()
  completed!: boolean;

  @ApiProperty({ enum: ['available', 'locked', 'unavailable'] })
  availability!: 'available' | 'locked' | 'unavailable';

  @ApiProperty({ type: String, nullable: true })
  availabilityReason!: string | null;

  @ApiProperty({ type: ExamSummaryDto, nullable: true })
  exam!: ExamSummaryDto | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  latestSubmittedAttemptId!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  latestSubmittedAt!: string | null;

  @ApiProperty({ type: Number, nullable: true })
  latestScore!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  latestTotalItems!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  latestAccuracyPct!: number | null;

  @ApiProperty()
  submittedAttemptCount!: number;
}
