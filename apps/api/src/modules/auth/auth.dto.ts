import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsIn,
  MaxLength,
  IsString,
  IsUUID,
  Matches,
  MinLength,
} from 'class-validator';

export class RegisterDto {
  @ApiProperty({ example: 'reviewee@lisensyado.ph' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'Juan Dela Cruz' })
  @IsString()
  @MinLength(2)
  fullName!: string;

  @ApiProperty({ example: 'Juan' })
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  @Matches(/\S/)
  nickname!: string;

  @ApiProperty({ example: 'University of the Philippines - Diliman' })
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  @Matches(/\S/)
  schoolName!: string;

  @ApiProperty({ minLength: 8 })
  @IsString()
  @MinLength(8)
  password!: string;
}

export class LoginDto {
  @ApiProperty({ example: 'reviewee@lisensyado.ph' })
  @IsEmail()
  email!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  password!: string;
}

export class LoginApprovalChallengeDto {
  @ApiProperty({ enum: [true] })
  requiresApproval!: true;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;
}

export class LoginApprovalStatusDto {
  @ApiProperty({ enum: ['pending', 'denied', 'expired'] })
  @IsIn(['pending', 'denied', 'expired'])
  status!: 'pending' | 'denied' | 'expired';

  @ApiPropertyOptional({ format: 'date-time', nullable: true })
  expiresAt!: string | null;
}

export class PendingLoginRequestDto {
  @ApiProperty({ format: 'uuid' })
  challengeId!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export class ResolveLoginRequestDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  challengeId!: string;
}

export class VerifyLoginEmailCodeDto {
  @ApiProperty({ example: '123456', pattern: '^\\d{6}$' })
  @IsString()
  @Matches(/^\d{6}$/)
  code!: string;
}

export class LoginEmailCodeSentDto {
  @ApiProperty({ example: 'ju***@gmail.com' })
  email!: string;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;
}

export class AuthErrorDto {
  @ApiProperty()
  statusCode!: number;

  @ApiProperty()
  message!: string;

  @ApiProperty()
  error!: string;
}

export class AuthUserDto {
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

  @ApiProperty({ enum: ['reviewee', 'admin'], example: 'reviewee' })
  role!: string;

  @ApiProperty({ type: String, nullable: true })
  targetExamDate!: string | null;

  @ApiProperty({ type: String, nullable: true })
  avatarUrl!: string | null;
}
