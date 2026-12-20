import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export const TIME_SESSION_ACTIVITY_TYPES = [
  'lesson',
  'practice',
  'flashcards',
  'review',
  'other',
] as const;
export type TimeSessionActivityType =
  (typeof TIME_SESSION_ACTIVITY_TYPES)[number];

export const TIME_SESSION_STATUSES = [
  'active',
  'paused',
  'completed',
  'expired',
  'abandoned',
] as const;
export type TimeSessionStatus = (typeof TIME_SESSION_STATUSES)[number];

export class StartTimeSessionDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  programId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  subjectId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  lessonId?: string;

  @ApiProperty({ enum: TIME_SESSION_ACTIVITY_TYPES, default: 'lesson' })
  @IsIn(TIME_SESSION_ACTIVITY_TYPES)
  activityType!: TimeSessionActivityType;

  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  activityId?: string;

  @ApiPropertyOptional({ maxLength: 128 })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  idempotencyKey?: string;
}

export class TimeSessionEventInputDto {
  @ApiPropertyOptional({ maxLength: 128 })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  clientEventId?: string;
}

export class TimeSessionDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  programId!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  subjectId!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  lessonId!: string | null;

  @ApiProperty({ enum: TIME_SESSION_ACTIVITY_TYPES })
  activityType!: TimeSessionActivityType;

  @ApiProperty({ type: String, nullable: true })
  activityId!: string | null;

  @ApiProperty({ enum: TIME_SESSION_STATUSES })
  status!: TimeSessionStatus;

  @ApiProperty({ format: 'date-time' })
  startedAt!: string;

  @ApiProperty({ format: 'date-time' })
  lastHeartbeatAt!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  pausedAt!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  endedAt!: string | null;

  @ApiProperty()
  activeSeconds!: number;

  @ApiProperty({ format: 'date-time' })
  serverTime!: string;

  @ApiProperty()
  heartbeatTimeoutSeconds!: number;

  @ApiProperty()
  recommendedHeartbeatSeconds!: number;

  @ApiPropertyOptional()
  deduplicated?: boolean;
}

export class DailyStudyMinutesDto {
  @ApiProperty({ example: '2026-12-19' })
  date!: string;

  @ApiProperty()
  activeSeconds!: number;

  @ApiProperty()
  activeMinutes!: number;

  @ApiProperty()
  sessionCount!: number;
}

export class SubjectStudyTimeDto {
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  subjectId!: string | null;

  @ApiProperty()
  subjectCode!: string;

  @ApiProperty()
  subjectName!: string;

  @ApiProperty()
  activeSeconds!: number;

  @ApiProperty()
  activeMinutes!: number;

  @ApiProperty()
  sessionCount!: number;
}

export class ActivityStudyTimeDto {
  @ApiProperty({ enum: TIME_SESSION_ACTIVITY_TYPES })
  activityType!: TimeSessionActivityType;

  @ApiProperty()
  activeSeconds!: number;

  @ApiProperty()
  activeMinutes!: number;

  @ApiProperty()
  sessionCount!: number;
}

export class TimeSessionSummaryDto {
  @ApiProperty()
  fromDate!: string;

  @ApiProperty()
  toDate!: string;

  @ApiProperty()
  todayActiveSeconds!: number;

  @ApiProperty()
  todayActiveMinutes!: number;

  @ApiProperty()
  weekActiveSeconds!: number;

  @ApiProperty()
  weekActiveMinutes!: number;

  @ApiProperty()
  totalActiveSeconds!: number;

  @ApiProperty()
  totalActiveMinutes!: number;

  @ApiProperty()
  totalSessions!: number;

  @ApiProperty()
  averageSessionMinutes!: number;

  @ApiProperty()
  activeDaysCount!: number;

  @ApiProperty({ type: [DailyStudyMinutesDto] })
  byDay!: DailyStudyMinutesDto[];

  @ApiProperty({ type: [SubjectStudyTimeDto] })
  bySubject!: SubjectStudyTimeDto[];

  @ApiProperty({ type: [ActivityStudyTimeDto] })
  byActivityType!: ActivityStudyTimeDto[];
}

export class TimeSessionHistoryDto {
  @ApiProperty({ type: [TimeSessionDto] })
  items!: TimeSessionDto[];

  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty()
  total!: number;

  @ApiProperty()
  hasMore!: boolean;
}
