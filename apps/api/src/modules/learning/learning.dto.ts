import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsString, IsUUID, MinLength } from 'class-validator';
import { LessonMaterialDto } from '../content/content.dto.js';

export class LessonDto {
  @ApiProperty()
  id!: string;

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

export class PracticeQuestionDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  subjectCode!: string;

  @ApiProperty({ enum: ['mcq', 'numerical'] })
  type!: string;

  @ApiProperty()
  prompt!: string;

  @ApiProperty({ type: [String] })
  choices!: string[];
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
