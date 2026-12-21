import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  CAPABILITY_CATALOG,
  type CapabilityKey,
} from './authorization.constants.js';

const CAPABILITY_KEYS = CAPABILITY_CATALOG.map((capability) => capability.key);
const STAFF_ROLE_NAME_PATTERN =
  /^\s*(?!admin\s*$)(?!reviewee\s*$)[A-Za-z0-9][A-Za-z0-9 _-]{0,49}\s*$/i;

export class CapabilityDto {
  @ApiProperty()
  key!: CapabilityKey;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  description!: string;

  @ApiProperty()
  group!: string;

  @ApiProperty()
  href!: string;

  @ApiProperty()
  navigationLabel!: string;
}

export class StaffRoleDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ type: String, nullable: true })
  description!: string | null;

  @ApiProperty({ enum: ['all', 'selected'] })
  programScope!: 'all' | 'selected';

  @ApiProperty({ type: [String], format: 'uuid' })
  programIds!: string[];

  @ApiProperty({ enum: ['draft', 'active', 'retired'] })
  status!: 'draft' | 'active' | 'retired';

  @ApiProperty({ type: [String] })
  capabilities!: string[];

  @ApiProperty({ type: [String] })
  navigationOrder!: string[];

  @ApiProperty()
  assignedUserCount!: number;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}

export class CreateStaffRoleDto {
  @ApiProperty({ minLength: 2, maxLength: 50 })
  @IsString()
  @MinLength(2)
  @MaxLength(50)
  @Matches(STAFF_ROLE_NAME_PATTERN)
  name!: string;

  @ApiPropertyOptional({ maxLength: 250 })
  @IsOptional()
  @IsString()
  @MaxLength(250)
  description?: string;

  @ApiProperty({ enum: ['all', 'selected'] })
  @IsIn(['all', 'selected'])
  programScope!: 'all' | 'selected';

  @ApiProperty({ type: [String], format: 'uuid', maxItems: 100 })
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  programIds!: string[];
}

export class UpdateStaffRoleDto {
  @ApiPropertyOptional({ minLength: 2, maxLength: 50 })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(50)
  @Matches(STAFF_ROLE_NAME_PATTERN)
  name?: string;

  @ApiPropertyOptional({ type: String, maxLength: 250, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(250)
  description?: string | null;

  @ApiPropertyOptional({ type: [String], enum: CAPABILITY_KEYS })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(CAPABILITY_KEYS.length)
  @IsIn(CAPABILITY_KEYS, { each: true })
  capabilities?: CapabilityKey[];

  @ApiPropertyOptional({ enum: ['all', 'selected'] })
  @IsOptional()
  @IsIn(['all', 'selected'])
  programScope?: 'all' | 'selected';

  @ApiPropertyOptional({ type: [String], format: 'uuid', maxItems: 100 })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  programIds?: string[];
}

export class SetStaffRoleAssignmentsDto {
  @ApiProperty({ type: [String], format: 'uuid', maxItems: 50 })
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(50)
  @IsUUID('4', { each: true })
  staffRoleIds!: string[];
}

export class UpdateStaffRoleLayoutDto {
  @ApiProperty({ type: [String], maxItems: 20 })
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  navigationOrder!: string[];
}

export class StaffRoleUserDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty()
  fullName!: string;

  @ApiProperty()
  role!: string;

  @ApiProperty({ type: [String], format: 'uuid' })
  staffRoleIds!: string[];
}

export class StaffRoleAuditDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  actorUserId!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  staffRoleId!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  targetUserId!: string | null;

  @ApiProperty()
  action!: string;

  @ApiProperty({ type: 'object', additionalProperties: true, nullable: true })
  beforeJson!: Record<string, unknown> | null;

  @ApiProperty({ type: 'object', additionalProperties: true, nullable: true })
  afterJson!: Record<string, unknown> | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export class UserPortalAccessDto {
  @ApiProperty({ type: [String] })
  capabilities!: string[];

  @ApiProperty({
    type: 'array',
    items: {
      type: 'object',
      required: [
        'id',
        'name',
        'capabilities',
        'programScope',
        'programIds',
        'navigationOrder',
        'navigation',
      ],
      properties: {
        id: { type: 'string', format: 'uuid' },
        name: { type: 'string' },
        capabilities: { type: 'array', items: { type: 'string' } },
        programScope: { type: 'string', enum: ['all', 'selected'] },
        programIds: {
          type: 'array',
          items: { type: 'string', format: 'uuid' },
        },
        navigationOrder: { type: 'array', items: { type: 'string' } },
        navigation: {
          type: 'array',
          items: {
            type: 'object',
            required: ['href', 'label'],
            properties: {
              href: { type: 'string' },
              label: { type: 'string' },
            },
          },
        },
      },
    },
  })
  staffRoles!: Array<{
    id: string;
    name: string;
    capabilities: string[];
    programScope: 'all' | 'selected';
    programIds: string[];
    navigationOrder: string[];
    navigation: { href: string; label: string }[];
  }>;
}
