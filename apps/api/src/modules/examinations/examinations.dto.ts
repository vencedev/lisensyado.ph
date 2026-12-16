import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsUUID } from 'class-validator';
import { DetailedSolutionDto } from '../content/content.dto.js';

export class ExamSummaryDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty()
  description!: string;

  @ApiProperty()
  durationMinutes!: number;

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
