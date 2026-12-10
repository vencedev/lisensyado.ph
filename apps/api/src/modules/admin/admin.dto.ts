import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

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
