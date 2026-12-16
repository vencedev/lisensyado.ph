import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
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
import { ProgramLeaderboardsDto, ProgramProgressDto } from './progress.dto.js';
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
