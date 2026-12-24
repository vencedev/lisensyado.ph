import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  PRESENCE_MODES,
  type PresenceMode,
} from '../../common/presence.js';
import {
  MAX_PROFILE_IMAGE_BYTES,
  PROFILE_IMAGE_CONTENT_TYPES,
} from './users.constants.js';

export class UserProfileDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty()
  fullName!: string;

  @ApiProperty({ type: String, nullable: true })
  nickname!: string | null;

  @ApiProperty({ type: String, nullable: true })
  schoolName!: string | null;

  @ApiProperty()
  role!: string;

  @ApiProperty({ type: String, nullable: true })
  targetExamDate!: string | null;

  @ApiProperty({ type: String, nullable: true })
  avatarUrl!: string | null;
}

export class UpdateUserProfileDto {
  @ApiProperty({ example: 'Juan Dela Cruz', minLength: 2, maxLength: 100 })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  fullName!: string;

  @ApiProperty({ type: String, required: false, nullable: true, maxLength: 40 })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  nickname?: string | null;

  @ApiProperty({ example: '2027-04-20', format: 'date' })
  @IsDateString()
  targetExamDate!: string;
}

export class CompleteOnboardingProfileDto {
  @ApiProperty({ example: 'Juan', minLength: 1, maxLength: 40 })
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  @Matches(/\S/)
  nickname!: string;

  @ApiProperty({
    example: 'University of the Philippines - Diliman',
    minLength: 2,
    maxLength: 200,
  })
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  @Matches(/\S/)
  schoolName!: string;
}

export class ProfileImageUploadRequestDto {
  @ApiProperty({ enum: PROFILE_IMAGE_CONTENT_TYPES })
  @IsIn(PROFILE_IMAGE_CONTENT_TYPES)
  contentType!: (typeof PROFILE_IMAGE_CONTENT_TYPES)[number];

  @ApiProperty({ minimum: 1, maximum: MAX_PROFILE_IMAGE_BYTES })
  @IsInt()
  @Min(1)
  @Max(MAX_PROFILE_IMAGE_BYTES)
  size!: number;
}

export class ProfileImageUploadUrlDto {
  @ApiProperty()
  uploadUrl!: string;

  @ApiProperty()
  objectKey!: string;
}

export class SetProfileImageDto {
  @ApiProperty({ maxLength: 512 })
  @IsString()
  @MinLength(1)
  @MaxLength(512)
  objectKey!: string;
}

export class UpdatePresenceDto {
  @ApiPropertyOptional({ enum: PRESENCE_MODES })
  @IsOptional()
  @IsIn(PRESENCE_MODES)
  mode?: PresenceMode;
}

export class UserPresenceDto {
  @ApiProperty({ enum: PRESENCE_MODES })
  mode!: PresenceMode;

  @ApiProperty({ enum: PRESENCE_MODES })
  effectiveStatus!: PresenceMode;

  @ApiProperty({ type: String, nullable: true })
  lastActiveAt!: string | null;
}
