import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  MinLength,
} from 'class-validator';
import { LessonMaterialDto } from '../content/content.dto.js';
import { SubjectTreeDto } from '../courses/courses.dto.js';

export class LessonDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ format: 'uuid' })
  subjectId!: string;

  @ApiProperty()
  subjectCode!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty()
  summary!: string;

  @ApiProperty({ type: String, nullable: true })
  bodyMarkdown!: string | null;

  @ApiProperty()
  isFreePreview!: boolean;

  @ApiProperty()
  locked!: boolean;

  @ApiProperty()
  completed!: boolean;

  @ApiProperty({ type: [LessonMaterialDto] })
  materials!: LessonMaterialDto[];
}

export class CreateLessonAnnotationDto {
  @ApiProperty({ enum: ['highlight', 'marker', 'bookmark', 'markdown-note'] })
  @IsIn(['highlight', 'marker', 'bookmark', 'markdown-note'])
  kind!: 'highlight' | 'marker' | 'bookmark' | 'markdown-note';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  blockId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  startOffset?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  endOffset?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  selectedText?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  markdown?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  color?: string;
}

export class LessonAnnotationDto {
  @ApiProperty()
  id!: string;
  @ApiProperty()
  lessonId!: string;
  @ApiProperty()
  kind!: string;
  @ApiProperty({ nullable: true })
  blockId!: string | null;
  @ApiProperty({ nullable: true })
  startOffset!: number | null;
  @ApiProperty({ nullable: true })
  endOffset!: number | null;
  @ApiProperty({ nullable: true })
  selectedText!: string | null;
  @ApiProperty({ nullable: true })
  markdown!: string | null;
  @ApiProperty({ nullable: true })
  color!: string | null;
  @ApiProperty()
  unavailable!: boolean;
}

export class LessonDocumentSearchResultDto {
  @ApiProperty()
  lessonId!: string;
  @ApiProperty()
  title!: string;
  @ApiProperty()
  subjectCode!: string;
  @ApiProperty()
  blockId!: string;
  @ApiProperty()
  excerpt!: string;
}

export class PracticeQuestionDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ format: 'uuid' })
  subjectId!: string;

  @ApiProperty()
  subjectCode!: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  sourceLessonId!: string | null;

  @ApiProperty({ type: String, nullable: true })
  lessonTitle!: string | null;

  @ApiProperty({ enum: ['mcq', 'numerical'] })
  type!: string;

  @ApiProperty()
  prompt!: string;

  @ApiProperty({ type: String, nullable: true })
  diagramSvg!: string | null;

  @ApiProperty({ type: [String] })
  tags!: string[];

  @ApiProperty({ type: [String] })
  choices!: string[];
}

export class LessonFlashcardDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  subjectCode!: string;

  @ApiProperty()
  front!: string;

  @ApiProperty()
  back!: string;

  @ApiProperty()
  isFreePreview!: boolean;

  @ApiProperty()
  activated!: boolean;

  @ApiProperty({ type: String, nullable: true })
  sourceItemId!: string | null;
}

export class ActivateLessonFlashcardsDto {
  @ApiProperty({ type: [String], format: 'uuid' })
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  flashcardIds!: string[];
}

export class FlashcardDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  subjectCode!: string;

  @ApiProperty()
  front!: string;

  @ApiProperty()
  back!: string;

  @ApiProperty({ type: String, nullable: true })
  lastRating!: string | null;
}

export class LearningOverviewDto {
  @ApiProperty({ type: () => [SubjectTreeDto] })
  topics!: SubjectTreeDto[];

  @ApiProperty({ type: [LessonDto] })
  lessons!: LessonDto[];

  @ApiProperty({ type: [PracticeQuestionDto] })
  practiceQuestions!: PracticeQuestionDto[];

  @ApiProperty({ type: [FlashcardDto] })
  flashcards!: FlashcardDto[];
}

export class CheckPracticeDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  questionId!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  answer!: string;
}

export class PracticeResultDto {
  @ApiProperty()
  correct!: boolean;

  @ApiProperty()
  correctAnswer!: string;

  @ApiProperty()
  explanation!: string;
}

export class ReviewFlashcardDto {
  @ApiProperty({ enum: ['again', 'hard', 'good', 'easy'] })
  @IsIn(['again', 'hard', 'good', 'easy'])
  rating!: 'again' | 'hard' | 'good' | 'easy';
}

export class FlashcardReviewResultDto {
  @ApiProperty()
  flashcardId!: string;

  @ApiProperty()
  rating!: string;

  @ApiProperty()
  nextReviewAt!: string;
}

export class StreakDto {
  @ApiProperty()
  streakCount!: number;

  @ApiProperty()
  checkedInToday!: boolean;
}
