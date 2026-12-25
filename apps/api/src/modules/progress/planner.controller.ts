import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  type AuthenticatedRequest,
  SessionGuard,
} from '../auth/session.guard.js';
import {
  CreateStudyPlanItemDto,
  GenerateAdaptivePlanDto,
  LogStudySessionDto,
  StudyPlanItemDto,
  StudyPlanScheduleRangeQueryDto,
  StudyPlannerDto,
  TodayRecommendationsDto,
  UpdateSubjectTargetDto,
} from './planner.dto.js';
import { PlannerService } from './planner.service.js';

@ApiTags('planner')
@ApiCookieAuth('session')
@UseGuards(SessionGuard)
@Controller('planner')
export class PlannerController {
  constructor(private readonly plannerService: PlannerService) {}

  @Get('programs/:programId')
  @ApiOkResponse({ type: StudyPlannerDto })
  getStudyPlanner(
    @Req() req: AuthenticatedRequest,
    @Param('programId', ParseUUIDPipe) programId: string,
  ): Promise<StudyPlannerDto> {
    return this.plannerService.getStudyPlanner(req.user.id, programId);
  }

  @Get('programs/:programId/schedule')
  @ApiOkResponse({ type: StudyPlanItemDto, isArray: true })
  getStudyPlanSchedule(
    @Req() req: AuthenticatedRequest,
    @Param('programId', ParseUUIDPipe) programId: string,
    @Query() range: StudyPlanScheduleRangeQueryDto,
  ): Promise<StudyPlanItemDto[]> {
    return this.plannerService.getStudyPlanSchedule(
      req.user.id,
      programId,
      range,
    );
  }

  @Put('programs/:programId/targets')
  @ApiOkResponse({ type: StudyPlannerDto })
  upsertSubjectTarget(
    @Req() req: AuthenticatedRequest,
    @Param('programId', ParseUUIDPipe) programId: string,
    @Body() dto: UpdateSubjectTargetDto,
  ): Promise<StudyPlannerDto> {
    return this.plannerService.upsertSubjectTarget(req.user.id, programId, dto);
  }

  @Post('programs/:programId/generate')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: StudyPlannerDto })
  generateAdaptiveSchedule(
    @Req() req: AuthenticatedRequest,
    @Param('programId', ParseUUIDPipe) programId: string,
    @Body() dto: GenerateAdaptivePlanDto,
  ): Promise<StudyPlannerDto> {
    return this.plannerService.generateAdaptiveSchedule(
      req.user.id,
      programId,
      dto.dailyMinutes,
      dto.studyMethod,
      dto.studyTechnique,
      dto.pomodoroFocusMinutes,
    );
  }

  @Post('programs/:programId/setup')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: StudyPlannerDto })
  completeSetup(
    @Req() req: AuthenticatedRequest,
    @Param('programId', ParseUUIDPipe) programId: string,
    @Body() dto: GenerateAdaptivePlanDto,
  ): Promise<StudyPlannerDto> {
    return this.plannerService.completeSetup(
      req.user.id,
      programId,
      dto.dailyMinutes,
      dto.studyMethod,
      dto.studyTechnique,
      {
        focusMinutes: dto.pomodoroFocusMinutes,
        shortBreakMinutes: dto.pomodoroShortBreakMinutes,
        longBreakMinutes: dto.pomodoroLongBreakMinutes,
        cyclesBeforeLongBreak: dto.pomodoroCyclesBeforeLongBreak,
      },
    );
  }

  @Get('programs/:programId/today')
  @ApiOkResponse({ type: TodayRecommendationsDto })
  getTodayRecommendations(
    @Req() req: AuthenticatedRequest,
    @Param('programId', ParseUUIDPipe) programId: string,
  ): Promise<TodayRecommendationsDto> {
    return this.plannerService.getTodayRecommendations(req.user.id, programId);
  }

  @Post('programs/:programId/items')
  @ApiOkResponse({ type: StudyPlanItemDto })
  createPlanItem(
    @Req() req: AuthenticatedRequest,
    @Param('programId', ParseUUIDPipe) programId: string,
    @Body() dto: CreateStudyPlanItemDto,
  ): Promise<StudyPlanItemDto> {
    return this.plannerService.createPlanItem(req.user.id, programId, dto);
  }

  @Patch('items/:itemId/toggle')
  @ApiOkResponse({ type: StudyPlanItemDto })
  togglePlanItem(
    @Req() req: AuthenticatedRequest,
    @Param('itemId', ParseUUIDPipe) itemId: string,
  ): Promise<StudyPlanItemDto> {
    return this.plannerService.togglePlanItem(req.user.id, itemId);
  }

  @Delete('items/:itemId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  deletePlanItem(
    @Req() req: AuthenticatedRequest,
    @Param('itemId', ParseUUIDPipe) itemId: string,
  ): Promise<void> {
    return this.plannerService.deletePlanItem(req.user.id, itemId);
  }

  @Post('programs/:programId/sessions')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: StudyPlannerDto })
  logStudySession(
    @Req() req: AuthenticatedRequest,
    @Param('programId', ParseUUIDPipe) programId: string,
    @Body() dto: LogStudySessionDto,
  ): Promise<StudyPlannerDto> {
    return this.plannerService.logStudySession(req.user.id, programId, dto);
  }
}
