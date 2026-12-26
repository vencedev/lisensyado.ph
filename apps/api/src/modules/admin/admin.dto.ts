import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
  MinLength,
} from 'class-validator';
import {
  EXAM_TYPES,
  type ExamType,
} from '../examinations/examinations.constants.js';
import { LeaderboardSeasonDto, XpRewardsDto } from '../progress/progress.dto.js';

export const ASSIGNABLE_ROLES = ['reviewee', 'admin'] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export class UpdateUserRoleDto {
  @ApiProperty({ enum: ASSIGNABLE_ROLES })
  @IsIn(ASSIGNABLE_ROLES)
  role!: AssignableRole;
}

export class UpdateUserStatusDto {
  @ApiProperty()
  @IsBoolean()
  isActive!: boolean;
}

export class UpdateMultipleSessionLoginDto {
  @ApiProperty({ type: [String], format: 'uuid', maxItems: 100 })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  userIds!: string[];

  @ApiProperty()
  @IsBoolean()
  allowMultipleSessions!: boolean;
}

export class AdminUserDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty()
  fullName!: string;

  @ApiProperty({ type: String, nullable: true })
  nickname!: string | null;

  @ApiProperty({ enum: ASSIGNABLE_ROLES })
  role!: string;

  @ApiProperty()
  allowMultipleSessions!: boolean;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty({ type: String, nullable: true })
  targetExamDate!: string | null;
}

export class AdminSubscriptionRevocationDto {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty()
  revokedCount!: number;
}

export class AdminChangeUserProgramDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  programId!: string;

  @ApiProperty({ example: '2027-04-20', format: 'date' })
  @IsDateString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  targetExamDate!: string;
}

export class SetBoardExamDateDto {
  @ApiProperty({ example: '2027-04-20', format: 'date' })
  @IsDateString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  boardExamDate!: string;
}

export class AdminExamClassificationDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ enum: EXAM_TYPES })
  examType!: ExamType;

  @ApiProperty()
  isPublished!: boolean;

  @ApiProperty({ minimum: 0, maximum: 2147483647 })
  xpAward!: number;
}

export class AdminLeaderboardManagementDto {
  @ApiProperty({ type: XpRewardsDto })
  rewards!: XpRewardsDto;

  @ApiProperty({ type: LeaderboardSeasonDto, nullable: true })
  currentSeason!: LeaderboardSeasonDto | null;

  @ApiProperty({ type: [AdminExamClassificationDto] })
  exams!: AdminExamClassificationDto[];
}

export class AdminProgramBoardExamDateDto {
  @ApiProperty({ type: String, nullable: true, format: 'date' })
  boardExamDate!: string | null;
}

export class UpdateExamTypeDto {
  @ApiProperty({ enum: EXAM_TYPES })
  @IsIn(EXAM_TYPES)
  examType!: ExamType;
}

export class UpdateExamXpAwardDto {
  @ApiProperty({ minimum: 0, maximum: 2147483647 })
  @IsInt()
  @Min(0)
  @Max(2147483647)
  xpAward!: number;
}

export class CreateAdminExamDto {
  @ApiProperty({ minLength: 3 })
  @IsString()
  @MinLength(3)
  title!: string;

  @ApiProperty()
  @IsString()
  description!: string;

  @ApiProperty({ minimum: 5, maximum: 600 })
  @IsInt()
  @Min(5)
  @Max(600)
  durationMinutes!: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 2147483647, default: 50 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2147483647)
  xpAward?: number;

  @ApiPropertyOptional({ enum: EXAM_TYPES, default: 'mock_board' })
  @IsOptional()
  @IsIn(EXAM_TYPES)
  examType?: ExamType;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isFreePreview?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;

  @ApiPropertyOptional({ type: [String], format: 'uuid' })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  questionIds?: string[];
}

export class AdminOverviewSummaryDto {
  @ApiProperty()
  totalReviewees!: number;

  @ApiProperty()
  newRevieweesLast30Days!: number;

  @ApiProperty()
  activeRevieweesLast7Days!: number;

  @ApiProperty()
  activePrograms!: number;

  @ApiProperty()
  totalPrograms!: number;

  @ApiProperty()
  totalLessonsCompleted!: number;

  @ApiProperty()
  totalExamAttemptsSubmitted!: number;

  @ApiProperty({ type: Number, nullable: true })
  averageExamScorePct!: number | null;

  @ApiProperty()
  totalRevenuePhp!: number;

  @ApiProperty()
  activeSubscriptions!: number;

  @ApiProperty()
  pendingPaymentProofs!: number;

  @ApiProperty()
  pendingPaymentValuePhp!: number;
}

export class AdminProgramReportDto {
  @ApiProperty({ format: 'uuid' })
  programId!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty()
  enrolledReviewees!: number;

  @ApiProperty()
  activeSubscribers!: number;

  @ApiProperty()
  revenuePhp!: number;

  @ApiProperty()
  subjectsCount!: number;

  @ApiProperty()
  lessonsTotal!: number;

  @ApiProperty()
  questionsTotal!: number;

  @ApiProperty()
  flashcardsTotal!: number;

  @ApiProperty()
  examsTotal!: number;

  @ApiProperty()
  lessonCompletionsCount!: number;

  @ApiProperty()
  avgLessonCompletionPct!: number;

  @ApiProperty()
  flashcardReviewsCount!: number;

  @ApiProperty()
  examAttemptsCount!: number;

  @ApiProperty({ type: Number, nullable: true })
  averageExamScorePct!: number | null;

  @ApiProperty()
  readinessIndexPct!: number;
}

export class AdminMonthlyRevenueDto {
  @ApiProperty({ example: '2026-12' })
  month!: string;

  @ApiProperty({ example: 'Dec' })
  label!: string;

  @ApiProperty()
  revenuePhp!: number;

  @ApiProperty()
  subscriptionsCount!: number;

  @ApiProperty()
  approvedProofsCount!: number;
}

export class AdminPaymentsReportDto {
  @ApiProperty()
  totalRevenuePhp!: number;

  @ApiProperty()
  activeSubscriptions!: number;

  @ApiProperty()
  approvedCount!: number;

  @ApiProperty()
  approvedPhp!: number;

  @ApiProperty()
  pendingCount!: number;

  @ApiProperty()
  pendingPhp!: number;

  @ApiProperty()
  rejectedCount!: number;

  @ApiProperty()
  rejectedPhp!: number;

  @ApiProperty({ type: [AdminMonthlyRevenueDto] })
  monthlyRevenue!: AdminMonthlyRevenueDto[];
}

export class AdminMonthlyActivityDto {
  @ApiProperty({ example: '2026-12' })
  month!: string;

  @ApiProperty({ example: 'Dec' })
  label!: string;

  @ApiProperty()
  newReviewees!: number;

  @ApiProperty()
  lessonCompletions!: number;

  @ApiProperty()
  examAttempts!: number;
}

export class AdminReportVisibleSectionsDto {
  @ApiProperty()
  programs!: boolean;

  @ApiProperty()
  exams!: boolean;

  @ApiProperty()
  payments!: boolean;

  @ApiProperty()
  users!: boolean;

  @ApiProperty()
  support!: boolean;
}

export class AdminReportScopeDto {
  @ApiProperty()
  portalName!: string;

  @ApiProperty()
  isFullAdmin!: boolean;

  @ApiProperty({ enum: ['all', 'selected'] })
  programScope!: 'all' | 'selected';

  @ApiProperty({ type: [String], format: 'uuid' })
  programIds!: string[];

  @ApiProperty({ type: AdminReportVisibleSectionsDto })
  visibleSections!: AdminReportVisibleSectionsDto;
}

export class AdminSupportReportDto {
  @ApiProperty()
  totalThreads!: number;

  @ApiProperty()
  awaitingReplyCount!: number;

  @ApiProperty()
  messagesLast7Days!: number;
}

export class AdminOverviewReportDto {
  @ApiProperty()
  generatedAt!: string;

  @ApiProperty({ type: AdminReportScopeDto })
  scope!: AdminReportScopeDto;

  @ApiProperty({ type: AdminOverviewSummaryDto })
  summary!: AdminOverviewSummaryDto;

  @ApiProperty({ type: [AdminProgramReportDto] })
  programs!: AdminProgramReportDto[];

  @ApiProperty({ type: AdminPaymentsReportDto, nullable: true })
  payments!: AdminPaymentsReportDto | null;

  @ApiProperty({ type: AdminSupportReportDto, nullable: true })
  support!: AdminSupportReportDto | null;

  @ApiProperty({ type: [AdminMonthlyActivityDto] })
  activityTrend!: AdminMonthlyActivityDto[];
}
