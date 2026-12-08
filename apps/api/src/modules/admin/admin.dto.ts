import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export const ASSIGNABLE_ROLES = ['reviewee', 'instructor', 'admin'] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export class UpdateUserRoleDto {
  @ApiProperty({ enum: ASSIGNABLE_ROLES })
  @IsIn(ASSIGNABLE_ROLES)
  role!: AssignableRole;
}
