import { ApiProperty } from '@nestjs/swagger';
import { IsDateString, IsIn, Matches } from 'class-validator';
import {
  EXAM_TYPES,
  type ExamType,
} from '../examinations/examinations.constants.js';
import { LeaderboardSeasonDto } from '../progress/progress.dto.js';

export const ASSIGNABLE_ROLES = ['reviewee', 'instructor', 'admin'] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export class UpdateUserRoleDto {
  @ApiProperty({ enum: ASSIGNABLE_ROLES })
  @IsIn(ASSIGNABLE_ROLES)
  role!: AssignableRole;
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

  @ApiProperty()
  role!: string;

  @ApiProperty({ type: String, nullable: true })
  targetExamDate!: string | null;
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
}

export class AdminLeaderboardManagementDto {
  @ApiProperty({ type: LeaderboardSeasonDto, nullable: true })
  currentSeason!: LeaderboardSeasonDto | null;

  @ApiProperty({ type: [AdminExamClassificationDto] })
  exams!: AdminExamClassificationDto[];
}

export class UpdateExamTypeDto {
  @ApiProperty({ enum: EXAM_TYPES })
  @IsIn(EXAM_TYPES)
  examType!: ExamType;
}
