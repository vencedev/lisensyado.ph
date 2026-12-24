import {
  Body,
  BadRequestException,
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
import {
  type AuthenticatedRequest,
  SessionGuard,
} from '../auth/session.guard.js';
import {
  StartTimeSessionDto,
  TIME_SESSION_ACTIVITY_TYPES,
  TimeSessionDto,
  type TimeSessionActivityType,
  TimeSessionEventInputDto,
  TimeSessionHistoryDto,
  TimeSessionSummaryDto,
} from './time-session.dto.js';
import { TimeSessionService } from './time-session.service.js';

@ApiTags('learning')
@ApiCookieAuth('session')
@UseGuards(SessionGuard)
@Controller('learning/time-sessions')
export class TimeSessionController {
  constructor(private readonly timeSessionService: TimeSessionService) {}

  @Post('start')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: TimeSessionDto })
  start(
    @Req() req: AuthenticatedRequest,
    @Body() dto: StartTimeSessionDto,
  ): Promise<TimeSessionDto> {
    return this.timeSessionService.startSession(req.user.id, dto);
  }

  @Get('active')
  @ApiOkResponse({ type: TimeSessionDto })
  getActive(
    @Req() req: AuthenticatedRequest,
  ): Promise<TimeSessionDto | null> {
    return this.timeSessionService.getActiveSession(req.user.id);
  }

  @Post(':sessionId/heartbeat')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: TimeSessionDto })
  heartbeat(
    @Req() req: AuthenticatedRequest,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() dto: TimeSessionEventInputDto,
  ): Promise<TimeSessionDto> {
    return this.timeSessionService.heartbeat(
      req.user.id,
      sessionId,
      dto?.clientEventId,
    );
  }

  @Post(':sessionId/pause')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: TimeSessionDto })
  pause(
    @Req() req: AuthenticatedRequest,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() dto: TimeSessionEventInputDto,
  ): Promise<TimeSessionDto> {
    return this.timeSessionService.pauseSession(
      req.user.id,
      sessionId,
      dto?.clientEventId,
    );
  }

  @Post(':sessionId/resume')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: TimeSessionDto })
  resume(
    @Req() req: AuthenticatedRequest,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() dto: TimeSessionEventInputDto,
  ): Promise<TimeSessionDto> {
    return this.timeSessionService.resumeSession(
      req.user.id,
      sessionId,
      dto?.clientEventId,
    );
  }

  @Post(':sessionId/stop')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: TimeSessionDto })
  stop(
    @Req() req: AuthenticatedRequest,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() dto: TimeSessionEventInputDto,
  ): Promise<TimeSessionDto> {
    return this.timeSessionService.stopSession(
      req.user.id,
      sessionId,
      dto?.clientEventId,
    );
  }

  @Get('summary')
  @ApiQuery({ name: 'programId', required: false, type: String })
  @ApiQuery({ name: 'from', required: false, type: String })
  @ApiQuery({ name: 'to', required: false, type: String })
  @ApiQuery({
    name: 'activityType',
    required: false,
    enum: TIME_SESSION_ACTIVITY_TYPES,
  })
  @ApiOkResponse({ type: TimeSessionSummaryDto })
  getSummary(
    @Req() req: AuthenticatedRequest,
    @Query('programId') programId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('activityType') activityType?: string,
  ): Promise<TimeSessionSummaryDto> {
    let resolvedActivityType: TimeSessionActivityType | undefined;
    if (activityType !== undefined) {
      const match = TIME_SESSION_ACTIVITY_TYPES.find(
        (type) => type === activityType,
      );
      if (!match) {
        throw new BadRequestException('activityType is invalid');
      }
      resolvedActivityType = match;
    }

    return this.timeSessionService.getSummary(req.user.id, {
      programId,
      from,
      to,
      activityType: resolvedActivityType,
    });
  }

  @Get('history')
  @ApiQuery({ name: 'programId', required: false, type: String })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiOkResponse({ type: TimeSessionHistoryDto })
  getHistory(
    @Req() req: AuthenticatedRequest,
    @Query('programId') programId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ): Promise<TimeSessionHistoryDto> {
    return this.timeSessionService.getHistory(req.user.id, {
      programId,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }
}
