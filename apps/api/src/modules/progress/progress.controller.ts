import { Controller, Get, Param, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  type AuthenticatedRequest,
  SessionGuard,
} from '../auth/session.guard.js';
import { ProgramProgressDto } from './progress.dto.js';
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
}
