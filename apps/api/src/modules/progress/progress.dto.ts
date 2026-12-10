import { ApiProperty } from '@nestjs/swagger';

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

export class ProgramLeaderboardsDto {
  @ApiProperty({ format: 'uuid' })
  programId!: string;

  @ApiProperty()
  programCode!: string;

  @ApiProperty()
  programName!: string;

  @ApiProperty({ type: LeaderboardSeasonDto, nullable: true })
  currentSeason!: LeaderboardSeasonDto | null;

  @ApiProperty({ type: [LeaderboardEntryDto] })
  averageExamScore!: LeaderboardEntryDto[];

  @ApiProperty({ type: [LeaderboardEntryDto] })
  readiness!: LeaderboardEntryDto[];

  @ApiProperty({ type: [LeaderboardEntryDto] })
  examActivity!: LeaderboardEntryDto[];
}
