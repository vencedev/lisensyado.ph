import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { RECOMMENDATION_REASON_CODES } from './analytics.config.js';

export class EngagementMetricsDto {
  @ApiProperty()
  activeMinutesToday!: number;

  @ApiProperty()
  activeMinutes7d!: number;

  @ApiProperty()
  sessions7d!: number;

  @ApiProperty()
  activeDays7d!: number;

  @ApiProperty()
  averageSessionMinutes!: number;

  @ApiProperty()
  streakCount!: number;
}

export class CoverageMetricsDto {
  @ApiProperty()
  lessonsCompleted!: number;

  @ApiProperty()
  lessonsTotal!: number;

  @ApiProperty()
  lessonsCoveragePct!: number;

  @ApiProperty()
  flashcardsReviewed!: number;

  @ApiProperty()
  flashcardsTotal!: number;

  @ApiProperty()
  flashcardsCoveragePct!: number;

  @ApiProperty()
  topicsStarted!: number;

  @ApiProperty()
  topicsTotal!: number;
}

export class MasteryMetricsDto {
  @ApiProperty()
  practiceAttemptsCount!: number;

  @ApiProperty({ type: Number, nullable: true })
  practiceAveragePct!: number | null;

  @ApiProperty()
  examsCompleted!: number;

  @ApiProperty({ type: Number, nullable: true })
  averageExamPct!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  latestExamPct!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  examTrendDeltaPct!: number | null;
}

export class ReadinessEstimateDto {
  @ApiProperty({ format: 'uuid' })
  programId!: string;

  @ApiProperty({ type: Number, nullable: true })
  readinessScore!: number | null;

  @ApiProperty({ enum: ['low', 'medium', 'high'] })
  confidenceLevel!: 'low' | 'medium' | 'high';

  @ApiProperty()
  confidenceExplanation!: string;

  @ApiProperty()
  algorithmVersion!: string;

  @ApiProperty()
  disclaimer!: string;

  @ApiProperty({ type: EngagementMetricsDto })
  engagement!: EngagementMetricsDto;

  @ApiProperty({ type: CoverageMetricsDto })
  coverage!: CoverageMetricsDto;

  @ApiProperty({ type: MasteryMetricsDto })
  mastery!: MasteryMetricsDto;
}

export class SubjectEngagementDto {
  @ApiProperty()
  activeMinutes7d!: number;
}

export class SubjectCoverageDto {
  @ApiProperty()
  lessonsCompleted!: number;

  @ApiProperty()
  lessonsTotal!: number;

  @ApiProperty()
  flashcardsReviewed!: number;

  @ApiProperty()
  flashcardsTotal!: number;

  @ApiProperty()
  coveragePct!: number;
}

export class SubjectMasteryDto {
  @ApiProperty()
  practiceAttemptsCount!: number;

  @ApiProperty({ type: Number, nullable: true })
  practiceAveragePct!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  masteryPct!: number | null;
}

export class SubjectAnalyticsDto {
  @ApiProperty({ format: 'uuid' })
  subjectId!: string;

  @ApiProperty()
  subjectCode!: string;

  @ApiProperty()
  subjectName!: string;

  @ApiProperty({ type: SubjectEngagementDto })
  engagement!: SubjectEngagementDto;

  @ApiProperty({ type: SubjectCoverageDto })
  coverage!: SubjectCoverageDto;

  @ApiProperty({ type: SubjectMasteryDto })
  mastery!: SubjectMasteryDto;

  @ApiProperty()
  needsAttention!: boolean;

  @ApiProperty({ type: String, nullable: true })
  attentionReason!: string | null;
}

export class AnalyticsTrendPointDto {
  @ApiProperty({ example: '2026-12-19' })
  snapshotDate!: string;

  @ApiProperty({ type: Number, nullable: true })
  readinessScore!: number | null;

  @ApiProperty({ enum: ['low', 'medium', 'high'] })
  confidenceLevel!: 'low' | 'medium' | 'high';

  @ApiProperty()
  activeMinutes7d!: number;

  @ApiProperty()
  lessonsCompleted!: number;

  @ApiProperty()
  algorithmVersion!: string;
}

export class RecommendationDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  programId!: string;

  @ApiProperty({
    enum: ['lesson', 'flashcards', 'practice', 'diagnostic', 'mixed_exam'],
  })
  recommendationType!: string;

  @ApiProperty({ enum: RECOMMENDATION_REASON_CODES })
  reasonCode!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty()
  description!: string;

  @ApiProperty()
  targetType!: string;

  @ApiProperty()
  targetId!: string;

  @ApiProperty()
  priority!: number;

  @ApiProperty({ type: Object })
  evidenceSnapshot!: Record<string, unknown>;

  @ApiProperty({ enum: ['active', 'dismissed', 'completed', 'expired'] })
  status!: string;

  @ApiProperty({ type: String, nullable: true, enum: ['useful', 'not_useful'] })
  feedback!: string | null;

  @ApiProperty()
  algorithmVersion!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;
}

export class AnalyticsOverviewDto {
  @ApiProperty({ format: 'uuid' })
  programId!: string;

  @ApiProperty()
  programCode!: string;

  @ApiProperty()
  programName!: string;

  @ApiProperty({ type: ReadinessEstimateDto })
  readiness!: ReadinessEstimateDto;

  @ApiProperty({ type: [SubjectAnalyticsDto] })
  subjects!: SubjectAnalyticsDto[];

  @ApiProperty({ type: [RecommendationDto] })
  recommendations!: RecommendationDto[];
}

export class RecommendationFeedbackDto {
  @ApiProperty({ enum: ['useful', 'not_useful'] })
  @IsIn(['useful', 'not_useful'])
  feedback!: 'useful' | 'not_useful';

  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}
