import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, MinLength } from 'class-validator';

export class RegisterDto {
  @ApiProperty({ example: 'reviewee@lisensyado.ph' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'Juan Dela Cruz' })
  @IsString()
  @MinLength(2)
  fullName!: string;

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

export class AuthUserDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty()
  fullName!: string;

  @ApiProperty({ type: String, nullable: true })
  nickname!: string | null;

  @ApiProperty({ example: 'reviewee' })
  role!: string;

  @ApiProperty({ type: String, nullable: true })
  targetExamDate!: string | null;

  @ApiProperty({ type: String, nullable: true })
  avatarUrl!: string | null;
}
