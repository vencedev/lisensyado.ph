import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  MinLength,
} from 'class-validator';

export class AuthoringSubjectDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;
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
  sortOrder!: number;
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

  @ApiPropertyOptional({ default: 0 })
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
