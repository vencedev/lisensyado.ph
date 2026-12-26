import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOkResponse,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { RequireRoles, RolesGuard } from '../auth/roles.guard.js';
import {
  type AuthenticatedRequest,
  SessionGuard,
} from '../auth/session.guard.js';
import {
  CheckQuestionOfTheDayDto,
  ProgramLeaderboardsDto,
  ProgramProgressDto,
  QuestionOfTheDayCheckResultDto,
  SeasonXpDto,
} from './progress.dto.js';
import { ProgressService } from './progress.service.js';

@ApiTags('progress')
@ApiCookieAuth('session')
@UseGuards(SessionGuard)
@Controller('progress')
export class ProgressController {
  constructor(private readonly progressService: ProgressService) {}

  // route: GET /progress/programs/:programId -> SessionGuard -> ProgressService.getProgramProgress -> 200 ProgramProgressDto
  @Get('programs/:programId')
  @ApiOkResponse({ type: ProgramProgressDto })
  getProgramProgress(
    @Req() req: AuthenticatedRequest,
    @Param('programId') programId: string,
  ): Promise<ProgramProgressDto> {
    return this.progressService.getProgramProgress(req.user.id, programId);
  }

  // route: GET /progress/programs/:programId/xp -> registered reviewee -> own season rewards
  @Get('programs/:programId/xp')
  @UseGuards(RolesGuard)
  @RequireRoles('reviewee')
  @ApiOkResponse({ type: SeasonXpDto })
  getSeasonXp(
    @Req() req: AuthenticatedRequest,
    @Param('programId', ParseUUIDPipe) programId: string,
  ): Promise<SeasonXpDto> {
    return this.progressService.getSeasonXp(req.user.id, programId);
  }

  @Post('programs/:programId/question-of-the-day/check')
  @UseGuards(RolesGuard)
  @RequireRoles('reviewee')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: QuestionOfTheDayCheckResultDto })
  checkQuestionOfTheDay(
    @Req() req: AuthenticatedRequest,
    @Param('programId', ParseUUIDPipe) programId: string,
    @Body() dto: CheckQuestionOfTheDayDto,
  ): Promise<QuestionOfTheDayCheckResultDto> {
    return this.progressService.checkQuestionOfTheDay(
      req.user.id,
      programId,
      dto.questionId,
      dto.answer,
    );
  }

  // route: GET /progress/programs/:programId/leaderboards/current -> SessionGuard + RolesGuard('reviewee') -> verify registration -> 200 ProgramLeaderboardsDto
  @Get('programs/:programId/leaderboards/current')
  @UseGuards(RolesGuard)
  @RequireRoles('reviewee')
  @ApiQuery({ name: 'period', required: false, enum: ['season', 'weekly', 'monthly'] })
  @ApiQuery({ name: 'scope', required: false, enum: ['program', 'global'] })
  @ApiQuery({ name: 'subjectCode', required: false, type: String })
  @ApiOkResponse({ type: ProgramLeaderboardsDto })
  getProgramLeaderboards(
    @Req() req: AuthenticatedRequest,
    @Param('programId', ParseUUIDPipe) programId: string,
    @Query('period') period?: 'season' | 'weekly' | 'monthly',
    @Query('scope') scope?: 'program' | 'global',
    @Query('subjectCode') subjectCode?: string,
  ): Promise<ProgramLeaderboardsDto> {
    const safePeriod =
      period === 'weekly' || period === 'monthly' ? period : 'season';
    const safeScope = scope === 'global' ? 'global' : 'program';
    return this.progressService.getProgramLeaderboards(req.user.id, programId, {
      period: safePeriod,
      scope: safeScope,
      subjectCode,
    });
  }
}
