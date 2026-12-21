import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsDefined,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  IsUrl,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export const MAX_LESSON_MATERIAL_CONTENT_LENGTH = 2_147_483_647;

export class LessonMaterialDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ enum: ['pdf', 'image', 'video'] })
  type!: 'pdf' | 'image' | 'video';

  @ApiProperty()
  url!: string;

  @ApiProperty({ type: String, nullable: true })
  contentType!: string | null;
}

export class AuthoringSubjectDto {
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

export class AuthoringLessonDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  subjectId!: string;

  @ApiProperty()
  subjectCode!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty()
  summary!: string;

  @ApiProperty()
  bodyMarkdown!: string;

  @ApiProperty()
  isFreePreview!: boolean;

  @ApiProperty()
  estimatedMinutes!: number;

  @ApiProperty()
  sortOrder!: number;

  @ApiProperty({ type: [LessonMaterialDto] })
  materials!: LessonMaterialDto[];
}

export class LessonMaterialUploadRequestDto {
  @ApiProperty({ enum: ['pdf', 'image'] })
  @IsIn(['pdf', 'image'])
  type!: 'pdf' | 'image';

  @ApiProperty({
    enum: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
  })
  @IsIn(['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
  @IsString()
  contentType!: string;

  @ApiProperty({ minimum: 1, maximum: MAX_LESSON_MATERIAL_CONTENT_LENGTH })
  @IsInt()
  @Min(1)
  @Max(MAX_LESSON_MATERIAL_CONTENT_LENGTH)
  contentLength!: number;
}

export class LessonMaterialUploadUrlDto {
  @ApiProperty()
  uploadUrl!: string;

  @ApiProperty()
  objectKey!: string;
}

export class CreateLessonMaterialDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  title!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  objectKey!: string;
}

export class CreateLessonVideoDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  title!: string;

  @ApiProperty()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  videoUrl!: string;
}

export class ImportEmbeddedLessonDocumentDto {
  @ApiProperty({ type: 'object', additionalProperties: true })
  @IsDefined()
  @IsObject()
  document!: Record<string, unknown>;
}

export class EmbeddedLessonDocumentImportDto {
  @ApiProperty()
  objectKey!: string;

  @ApiProperty({ type: [String] })
  warnings!: string[];

  @ApiProperty()
  questionCount!: number;

  @ApiProperty()
  flashcardCount!: number;
}

export class EmbeddedLessonDocumentPreviewDto {
  @ApiProperty({ type: 'object', additionalProperties: true })
  document!: Record<string, unknown>;

  @ApiProperty({ type: [String] })
  warnings!: string[];

  @ApiProperty()
  questionCount!: number;

  @ApiProperty()
  flashcardCount!: number;
}

export class IncorrectChoiceExplanationDto {
  @ApiProperty()
  @IsString()
  choice!: string;

  @ApiProperty()
  @IsString()
  reason!: string;
}

export class DetailedSolutionDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @IsString({ each: true })
  givenValues!: string[];

  @ApiProperty({ type: [String] })
  @IsArray()
  @IsString({ each: true })
  requiredVariables!: string[];

  @ApiProperty()
  @IsString()
  formulaSelection!: string;

  @ApiProperty({ type: [String] })
  @IsArray()
  @IsString({ each: true })
  steps!: string[];

  @ApiProperty()
  @IsString()
  unitsAndFinalAnswer!: string;

  @ApiProperty()
  @IsString()
  engineeringConcept!: string;

  @ApiProperty({ type: [IncorrectChoiceExplanationDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => IncorrectChoiceExplanationDto)
  incorrectChoices!: IncorrectChoiceExplanationDto[];
}

export class AuthoringQuestionDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  subjectId!: string;

  @ApiProperty()
  subjectCode!: string;

  @ApiProperty({ enum: ['mcq', 'numerical'] })
  type!: string;

  @ApiProperty()
  prompt!: string;

  @ApiProperty({ type: [String] })
  choices!: string[];

  @ApiProperty()
  answerKey!: string;

  @ApiProperty()
  explanation!: string;

  @ApiPropertyOptional({ type: DetailedSolutionDto, nullable: true })
  detailedSolution?: DetailedSolutionDto | null;

  @ApiProperty()
  isFreePreview!: boolean;

  @ApiProperty()
  version!: number;
}

export class AuthoringFlashcardDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  subjectId!: string;

  @ApiProperty()
  subjectCode!: string;

  @ApiProperty()
  front!: string;

  @ApiProperty()
  back!: string;

  @ApiProperty()
  isFreePreview!: boolean;

  @ApiProperty()
  sortOrder!: number;
}

export class ProgramAuthoringDto {
  @ApiProperty({ type: [AuthoringSubjectDto] })
  subjects!: AuthoringSubjectDto[];

  @ApiProperty({ type: [AuthoringLessonDto] })
  lessons!: AuthoringLessonDto[];

  @ApiProperty({ type: [AuthoringQuestionDto] })
  questions!: AuthoringQuestionDto[];

  @ApiProperty({ type: [AuthoringFlashcardDto] })
  flashcards!: AuthoringFlashcardDto[];
}

export class CreateLessonDto {
  @ApiProperty()
  @IsUUID()
  subjectId!: string;

  @ApiProperty()
  @IsString()
  @MinLength(2)
  title!: string;

  @ApiProperty()
  @IsString()
  @MinLength(2)
  summary!: string;

  @ApiProperty()
  @IsString()
  @MinLength(2)
  bodyMarkdown!: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isFreePreview?: boolean;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 600 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(600)
  estimatedMinutes?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class UpdateLessonDto {
  @ApiProperty()
  @IsString()
  @MinLength(2)
  title!: string;

  @ApiProperty()
  @IsString()
  @MinLength(2)
  summary!: string;

  @ApiProperty()
  @IsString()
  @MinLength(2)
  bodyMarkdown!: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 600 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(600)
  estimatedMinutes?: number;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  subjectId?: string;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class CreateQuestionDto {
  @ApiProperty()
  @IsUUID()
  subjectId!: string;

  @ApiProperty({ enum: ['mcq', 'numerical'] })
  @IsIn(['mcq', 'numerical'])
  type!: 'mcq' | 'numerical';

  @ApiProperty()
  @IsString()
  @MinLength(3)
  prompt!: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  choices?: string[];

  @ApiProperty()
  @IsString()
  @MinLength(1)
  answerKey!: string;

  @ApiProperty()
  @IsString()
  @MinLength(2)
  explanation!: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isFreePreview?: boolean;

  @ApiPropertyOptional({ type: DetailedSolutionDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => DetailedSolutionDto)
  detailedSolution?: DetailedSolutionDto;
}

export class CreateFlashcardDto {
  @ApiProperty()
  @IsUUID()
  subjectId!: string;

  @ApiProperty()
  @IsString()
  @MinLength(2)
  front!: string;

  @ApiProperty()
  @IsString()
  @MinLength(2)
  back!: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isFreePreview?: boolean;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}
