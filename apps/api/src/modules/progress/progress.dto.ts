import { IsInt, IsString, IsUUID, Max, Min, MinLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class SubjectProgressDto {
  @ApiProperty()
  subjectCode!: string;

  @ApiProperty()
  subjectName!: string;

  @ApiProperty()
  lessonsCompleted!: number;

  @ApiProperty()
  lessonsTotal!: number;

  @ApiProperty()
  flashcardsReviewed!: number;

  @ApiProperty()
  flashcardsTotal!: number;

  @ApiProperty()
  masteryPct!: number;
}

export class ExamScoreTrendDto {
  @ApiProperty()
  attemptId!: string;

  @ApiProperty()
  examId!: string;

  @ApiProperty()
  examTitle!: string;

  @ApiProperty()
  status!: string;

  @ApiProperty({ nullable: true, type: Number })
  score!: number | null;

  @ApiProperty()
  totalItems!: number;

  @ApiProperty()
  accuracyPct!: number;

  @ApiProperty({ nullable: true, type: String })
  submittedAt!: string | null;
}

export class ProgramProgressDto {
  @ApiProperty()
  programId!: string;

  @ApiProperty()
  programCode!: string;

  @ApiProperty()
  programName!: string;

  @ApiProperty()
  streakCount!: number;

  @ApiProperty()
  checkedInToday!: boolean;

  @ApiProperty()
  lessonsCompleted!: number;

  @ApiProperty()
  lessonsTotal!: number;

  @ApiProperty()
  flashcardsReviewed!: number;

  @ApiProperty()
  flashcardsTotal!: number;

  @ApiProperty()
  examsCompleted!: number;

  @ApiProperty({ nullable: true, type: Number })
  averageExamPct!: number | null;

  @ApiProperty()
  overallReadinessPct!: number;

  @ApiProperty({ type: [SubjectProgressDto] })
  subjects!: SubjectProgressDto[];

  @ApiProperty({ type: [ExamScoreTrendDto] })
  recentExams!: ExamScoreTrendDto[];
}

export class LeaderboardSeasonDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'date' })
  boardExamDate!: string;

  @ApiProperty({ format: 'date-time' })
  startsAt!: string;

  @ApiProperty({ type: String, nullable: true, format: 'date-time' })
  endsAt!: string | null;
}

export class LeaderboardEntryDto {
  @ApiProperty({ minimum: 1 })
  rank!: number;

  @ApiProperty()
  displayName!: string;

  @ApiProperty({ type: String, nullable: true, format: 'uri' })
  avatarUrl!: string | null;

  @ApiProperty()
  value!: number;

  @ApiProperty()
  isCurrentUser!: boolean;
}

export class LeaderboardPersonalSummaryDto {
  @ApiProperty()
  totalParticipants!: number;

  @ApiProperty({ type: Number, nullable: true })
  xpRank!: number | null;

  @ApiProperty()
  xpValue!: number;

  @ApiProperty({ type: Number, nullable: true })
  averageScoreRank!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  averageScoreValue!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  readinessRank!: number | null;

  @ApiProperty()
  readinessValue!: number;

  @ApiProperty({ type: Number, nullable: true })
  examActivityRank!: number | null;

  @ApiProperty()
  examActivityValue!: number;

  @ApiProperty()
  flaggedAttemptsExcluded!: number;
}

export class XpRewardsDto {
  @ApiProperty({ minimum: 0, maximum: 2147483647 })
  @IsInt()
  @Min(0)
  @Max(2147483647)
  lesson!: number;

  @ApiProperty({ minimum: 0, maximum: 2147483647 })
  @IsInt()
  @Min(0)
  @Max(2147483647)
  flashcard!: number;

  @ApiProperty({ minimum: 0, maximum: 2147483647 })
  @IsInt()
  @Min(0)
  @Max(2147483647)
  checkin!: number;

  @ApiProperty({ minimum: 0, maximum: 2147483647 })
  @IsInt()
  @Min(0)
  @Max(2147483647)
  perCorrect!: number;

  @ApiProperty({ minimum: 0, maximum: 2147483647 })
  @IsInt()
  @Min(0)
  @Max(2147483647)
  questionOfDay!: number;
}

export class CheckQuestionOfTheDayDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  questionId!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  answer!: string;
}

export class QuestionOfTheDayCheckResultDto {
  @ApiProperty()
  correct!: boolean;

  @ApiProperty()
  correctAnswer!: string;

  @ApiProperty()
  explanation!: string;

  @ApiProperty()
  firstTry!: boolean;

  @ApiProperty()
  xpAwarded!: number;
}

export class ProgramLeaderboardsDto {
  @ApiProperty({ type: XpRewardsDto })
  rewards!: XpRewardsDto;

  @ApiProperty({ format: 'uuid' })
  programId!: string;

  @ApiProperty()
  programCode!: string;

  @ApiProperty()
  programName!: string;

  @ApiProperty({ enum: ['season', 'weekly', 'monthly'] })
  period!: 'season' | 'weekly' | 'monthly';

  @ApiProperty({ enum: ['program', 'global'] })
  scope!: 'program' | 'global';

  @ApiProperty({ type: String, nullable: true })
  subjectCode!: string | null;

  @ApiProperty({ type: [String] })
  subjects!: string[];

  @ApiProperty({ type: LeaderboardSeasonDto, nullable: true })
  currentSeason!: LeaderboardSeasonDto | null;

  @ApiPropertyOptional({ type: LeaderboardPersonalSummaryDto, nullable: true })
  personalSummary?: LeaderboardPersonalSummaryDto | null;

  @ApiProperty({ type: [String] })
  fairPlayRules!: string[];

  @ApiProperty({ type: [LeaderboardEntryDto] })
  xp!: LeaderboardEntryDto[];

  @ApiProperty({ type: [LeaderboardEntryDto] })
  averageExamScore!: LeaderboardEntryDto[];

  @ApiProperty({ type: [LeaderboardEntryDto] })
  readiness!: LeaderboardEntryDto[];

  @ApiProperty({ type: [LeaderboardEntryDto] })
  examActivity!: LeaderboardEntryDto[];
}

export class ExamRewardDto {
  @ApiProperty()
  examId!: string;

  @ApiProperty()
  award!: number;

  @ApiProperty({ type: Number, nullable: true })
  earned!: number | null;
}

export class SeasonXpDto extends XpRewardsDto {
  @ApiProperty({ type: String, nullable: true })
  seasonId!: string | null;

  @ApiProperty()
  total!: number;

  @ApiProperty({ type: [String] })
  lessonIds!: string[];

  @ApiProperty({ type: [String] })
  completedOnlyIds!: string[];

  @ApiProperty({ type: [String] })
  flashcardIds!: string[];

  @ApiProperty()
  checkedToday!: boolean;

  @ApiProperty({ type: [ExamRewardDto] })
  exams!: ExamRewardDto[];
}
