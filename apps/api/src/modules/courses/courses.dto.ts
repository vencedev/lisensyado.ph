import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class SubjectDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ type: String, nullable: true })
  parentId!: string | null;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  description!: string;

  @ApiProperty()
  sortOrder!: number;
}

export class SubjectTreeDto extends SubjectDto {
  @ApiProperty({ type: () => [SubjectTreeDto] })
  children!: SubjectTreeDto[];
}

export class CreateSubjectDto {
  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  parentId?: string | null;

  @ApiProperty({ maxLength: 16 })
  @IsString()
  @MinLength(2)
  @MaxLength(16)
  @Matches(/^[A-Za-z0-9][A-Za-z0-9_-]*$/)
  code!: string;

  @ApiProperty({ maxLength: 120 })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @ApiProperty({ maxLength: 2000 })
  @IsString()
  @MinLength(2)
  @MaxLength(2000)
  description!: string;
}

export class UpdateSubjectDto {
  @ApiProperty({ maxLength: 16 })
  @IsString()
  @MinLength(2)
  @MaxLength(16)
  @Matches(/^[A-Za-z0-9][A-Za-z0-9_-]*$/)
  code!: string;

  @ApiProperty({ maxLength: 120 })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @ApiProperty({ maxLength: 2000 })
  @IsString()
  @MaxLength(2000)
  description!: string;

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  parentId?: string | null;
}

export class ReorderSubjectsDto {
  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  parentId?: string | null;

  @ApiProperty({ type: [String], format: 'uuid' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  subjectIds!: string[];
}

export class ProgramDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  description!: string;

  @ApiProperty({ type: String, nullable: true })
  examGuidelines!: string | null;

  @ApiProperty({ type: String, nullable: true })
  examCoverage!: string | null;

  @ApiProperty({ type: 'object', additionalProperties: true, nullable: true })
  examProgram!: Record<string, unknown> | null;

  @ApiProperty({ type: [SubjectDto] })
  subjects!: SubjectDto[];
}

export class CreateProgramDto {
  @ApiProperty({ maxLength: 16 })
  @IsString()
  @MinLength(2)
  @MaxLength(16)
  @Matches(/^[A-Za-z0-9][A-Za-z0-9_-]*$/)
  code!: string;

  @ApiProperty({ maxLength: 120 })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @ApiProperty({ maxLength: 2000 })
  @IsString()
  @MinLength(2)
  @MaxLength(2000)
  description!: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 8000 })
  @IsOptional()
  @IsString()
  @MaxLength(8000)
  examGuidelines?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 8000 })
  @IsOptional()
  @IsString()
  @MaxLength(8000)
  examCoverage?: string | null;
}

export class UpdateProgramExamInfoDto {
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 8000 })
  @IsOptional()
  @IsString()
  @MaxLength(8000)
  examGuidelines?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 8000 })
  @IsOptional()
  @IsString()
  @MaxLength(8000)
  examCoverage?: string | null;
}

export class ImportProgramExamJsonDto {
  @ApiProperty({ type: 'object', additionalProperties: true })
  @IsObject()
  document!: Record<string, unknown>;
}

export class RegisterProgramDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  programId!: string;
}

export class ProgramRegistrationDto {
  @ApiProperty()
  programId!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  registeredAt!: string;
}

export class OnboardingDto {
  @ApiProperty({ type: [String], format: 'uuid' })
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  programIds!: string[];

  @ApiProperty({ example: '2027-04-20' })
  @IsDateString()
  targetExamDate!: string;
}

export class RequestProgramChangeDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  programId!: string;

  @ApiProperty({ example: '2027-04-20', format: 'date' })
  @IsDateString()
  targetExamDate!: string;
}

export class ProgramChangeRequestDto {
  @ApiProperty() id!: string;
  @ApiProperty() userId!: string;
  @ApiProperty() userFullName!: string;
  @ApiProperty() userEmail!: string;
  @ApiProperty() status!: 'pending' | 'approved' | 'rejected';
  @ApiProperty() currentProgramId!: string;
  @ApiProperty() currentProgramCode!: string;
  @ApiProperty() currentProgramName!: string;
  @ApiProperty() requestedProgramId!: string;
  @ApiProperty() requestedProgramCode!: string;
  @ApiProperty() requestedProgramName!: string;
  @ApiProperty() targetExamDate!: string;
  @ApiProperty() requestedAt!: string;
  @ApiProperty({ type: String, nullable: true })
  decidedAt!: string | null;
  @ApiProperty({ type: String, nullable: true })
  rejectionReason!: string | null;
}

export class RejectProgramChangeRequestDto {
  @ApiProperty({ required: false, maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
