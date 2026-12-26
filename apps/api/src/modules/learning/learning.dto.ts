import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  DetailedSolutionDto,
  LessonMaterialDto,
} from '../content/content.dto.js';
import { SubjectTreeDto } from '../courses/courses.dto.js';

export const LESSON_MASTERY_PROBLEM_LIMIT = 3;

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
  estimatedMinutes!: number;

  @ApiProperty({ default: 0 })
  practiceAttemptsCount!: number;

  @ApiProperty({ default: 0 })
  practiceBestPercentage!: number;

  @ApiProperty({ default: false })
  practicePerfected!: boolean;

  @ApiProperty({ default: 0 })
  practiceQuestionCount!: number;

  @ApiProperty({
    default: 0,
    description: 'Questions answered in the best-scoring practice attempt.',
  })
  practiceAnsweredQuestionCount!: number;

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

export class PracticeQuestionGroupDiagramDto {
  @ApiProperty()
  svg!: string;

  @ApiProperty()
  alt!: string;

  @ApiPropertyOptional()
  caption?: string;
}

export class PracticeQuestionGroupImageDto {
  @ApiProperty()
  url!: string;

  @ApiProperty()
  alt!: string;

  @ApiPropertyOptional()
  caption?: string;
}

export class PracticeQuestionGroupTableDto {
  @ApiProperty({ type: 'array', items: {} })
  headers!: unknown[];

  @ApiProperty({
    type: 'array',
    items: { type: 'array', items: {} },
  })
  rows!: unknown[][];
}

export class PracticeQuestionGroupDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  label!: string;

  @ApiPropertyOptional()
  answerSource?: string;

  @ApiPropertyOptional()
  pastBoardExamLabel?: string;

  @ApiProperty()
  stem!: string;

  @ApiPropertyOptional({ type: PracticeQuestionGroupDiagramDto })
  diagram?: PracticeQuestionGroupDiagramDto;

  @ApiPropertyOptional({ type: PracticeQuestionGroupImageDto })
  image?: PracticeQuestionGroupImageDto;

  @ApiPropertyOptional({ type: PracticeQuestionGroupTableDto })
  table?: PracticeQuestionGroupTableDto;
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

  @ApiProperty({ default: 'medium', enum: ['easy', 'medium', 'hard'] })
  difficulty!: 'easy' | 'medium' | 'hard';

  @ApiProperty({ type: [String] })
  tags!: string[];

  @ApiProperty({ type: [String] })
  choices!: string[];

  @ApiPropertyOptional({ type: String, nullable: true })
  groupId?: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  groupOrder?: number | null;

  @ApiPropertyOptional({ type: PracticeQuestionGroupDto, nullable: true })
  group?: PracticeQuestionGroupDto | null;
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

  @ApiProperty({ format: 'uuid' })
  subjectId!: string;

  @ApiProperty()
  subjectCode!: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  sourceLessonId!: string | null;

  @ApiProperty()
  front!: string;

  @ApiProperty()
  back!: string;

  @ApiProperty({ type: String, nullable: true })
  lastRating!: string | null;
}

export class LearningTrailEntryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  lessonId!: string | null;

  @ApiProperty({ type: String, nullable: true })
  subjectCode!: string | null;

  @ApiProperty({ type: String, nullable: true })
  lessonTitle!: string | null;

  @ApiProperty({
    enum: [
      'lesson_opened',
      'lesson_completed',
      'practice_submitted',
      'practice_perfected',
    ],
  })
  eventType!:
    | 'lesson_opened'
    | 'lesson_completed'
    | 'practice_submitted'
    | 'practice_perfected';

  @ApiProperty()
  title!: string;

  @ApiProperty()
  message!: string;

  @ApiProperty()
  isRead!: boolean;

  @ApiProperty()
  createdAt!: string;
}

export class LearningNotificationsDto {
  @ApiProperty()
  unreadCount!: number;

  @ApiProperty({ type: [LearningTrailEntryDto] })
  items!: LearningTrailEntryDto[];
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

  @ApiProperty({ type: [LearningTrailEntryDto] })
  recentTrail!: LearningTrailEntryDto[];

  @ApiProperty({ default: 0 })
  unreadNotificationsCount!: number;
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

  @ApiPropertyOptional({ type: DetailedSolutionDto, nullable: true })
  detailedSolution?: DetailedSolutionDto | null;
}

export class QuestionSolutionDto {
  @ApiProperty({ format: 'uuid' })
  questionId!: string;

  @ApiProperty()
  correctAnswer!: string;

  @ApiProperty()
  explanation!: string;

  @ApiProperty({ type: String, nullable: true })
  diagramSvg!: string | null;

  @ApiProperty({ type: DetailedSolutionDto, nullable: true })
  detailedSolution!: DetailedSolutionDto | null;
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

export class LessonInlineQuestionDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: String, nullable: true })
  sourceItemId!: string | null;

  @ApiProperty({ enum: ['mcq', 'numerical'] })
  type!: string;

  @ApiProperty()
  prompt!: string;

  @ApiProperty({ type: [String] })
  choices!: string[];
}

export class LessonPracticeQuestionDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: String, nullable: true })
  sourceItemId!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  sourceLessonId!: string | null;

  @ApiProperty()
  type!: string;

  @ApiProperty({ enum: ['easy', 'medium', 'hard'] })
  difficulty!: 'easy' | 'medium' | 'hard';

  @ApiProperty({ type: [String] })
  tags!: string[];

  @ApiProperty()
  prompt!: string;

  @ApiProperty({ type: String, nullable: true })
  diagramSvg!: string | null;

  @ApiProperty({ type: [String] })
  choices!: string[];

  @ApiProperty({ type: String, nullable: true })
  groupId!: string | null;

  @ApiProperty({ type: Number, nullable: true })
  groupOrder!: number | null;

  @ApiProperty({ type: PracticeQuestionGroupDto, nullable: true })
  group!: PracticeQuestionGroupDto | null;
}

export class LessonPracticeProgressDto {
  @ApiProperty()
  attemptsCount!: number;

  @ApiProperty()
  bestScore!: number;

  @ApiProperty()
  totalQuestions!: number;

  @ApiProperty()
  bestPercentage!: number;

  @ApiProperty()
  perfected!: boolean;
}

export class LessonPracticeSetDto {
  @ApiProperty({ format: 'uuid' })
  lessonId!: string;

  @ApiProperty()
  lessonTitle!: string;

  @ApiProperty()
  subjectCode!: string;

  @ApiProperty({
    minimum: 1,
    maximum: LESSON_MASTERY_PROBLEM_LIMIT,
    example: LESSON_MASTERY_PROBLEM_LIMIT,
  })
  maxProblemsPerAttempt!: number;

  @ApiProperty({ type: [LessonPracticeQuestionDto] })
  questions!: LessonPracticeQuestionDto[];

  @ApiProperty({ type: LessonPracticeProgressDto })
  progress!: LessonPracticeProgressDto;
}

export class LessonPracticeAnswerDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  questionId!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  answer!: string;
}

export class SubmitLessonPracticeDto {
  @ApiProperty({ type: [LessonPracticeAnswerDto], minItems: 1 })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique((answer: LessonPracticeAnswerDto | null) => answer?.questionId)
  @ValidateNested({ each: true })
  @Type(() => LessonPracticeAnswerDto)
  answers!: LessonPracticeAnswerDto[];
}

export class LessonPracticeItemResultDto {
  @ApiProperty({ format: 'uuid' })
  questionId!: string;

  @ApiProperty({ enum: ['easy', 'medium', 'hard'] })
  difficulty!: 'easy' | 'medium' | 'hard';

  @ApiProperty()
  correct!: boolean;

  @ApiProperty()
  correctAnswer!: string;

  @ApiProperty()
  explanation!: string;

  @ApiProperty({ type: DetailedSolutionDto, nullable: true })
  detailedSolution!: DetailedSolutionDto | null;
}

export class LessonPracticeSubmitResultDto {
  @ApiProperty()
  score!: number;

  @ApiProperty()
  totalQuestions!: number;

  @ApiProperty()
  percentage!: number;

  @ApiProperty()
  perfected!: boolean;

  @ApiProperty({ type: LessonPracticeProgressDto })
  progress!: LessonPracticeProgressDto;

  @ApiProperty({ type: [LessonPracticeItemResultDto] })
  results!: LessonPracticeItemResultDto[];
}
