import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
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
  @ApiOkResponse({ type: ProgramLeaderboardsDto })
  getProgramLeaderboards(
    @Req() req: AuthenticatedRequest,
    @Param('programId', ParseUUIDPipe) programId: string,
  ): Promise<ProgramLeaderboardsDto> {
    return this.progressService.getProgramLeaderboards(req.user.id, programId);
  }
}
