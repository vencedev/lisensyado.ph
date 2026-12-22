import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import {
  type AuthenticatedRequest,
  SessionGuard,
} from '../auth/session.guard.js';
import {
  PRACTICE_AVAILABILITY_SOURCE_TYPES,
  PracticeAttemptDto,
  PracticeAvailabilityDto,
  PracticeAttemptSummaryDto,
  SavePracticeAttemptAnswerDto,
  StartDiagnosticAttemptDto,
  StartPracticeAttemptDto,
  SubmitPracticeAttemptDto,
  type PracticeAvailabilitySourceType,
} from './practice-attempt.dto.js';
import { PracticeAttemptService } from './practice-attempt.service.js';

@ApiTags('learning')
@ApiCookieAuth('session')
@UseGuards(SessionGuard)
@Controller('learning/practice')
export class PracticeAttemptController {
  constructor(private readonly practiceAttemptService: PracticeAttemptService) {}

  @Get('availability')
  @ApiQuery({
    name: 'sourceType',
    required: true,
    enum: PRACTICE_AVAILABILITY_SOURCE_TYPES,
  })
  @ApiQuery({ name: 'sourceId', required: true, type: String })
  @ApiOkResponse({ type: PracticeAvailabilityDto })
  getAvailability(
    @Req() req: AuthenticatedRequest,
    @Query('sourceType') sourceType: string,
    @Query('sourceId', ParseUUIDPipe) sourceId: string,
  ): Promise<PracticeAvailabilityDto> {
    if (sourceType !== 'topic' && sourceType !== 'lesson') {
      throw new BadRequestException('sourceType must be "topic" or "lesson"');
    }
    return this.practiceAttemptService.getAvailability(
      req.user.id,
      sourceType as PracticeAvailabilitySourceType,
      sourceId,
    );
  }

  @Post('diagnostics')
  @ApiCreatedResponse({ type: PracticeAttemptDto })
  startDiagnostic(
    @Req() req: AuthenticatedRequest,
    @Body() dto: StartDiagnosticAttemptDto,
  ): Promise<PracticeAttemptDto> {
    return this.practiceAttemptService.startDiagnosticAttempt(
      req.user.id,
      dto,
    );
  }

  @Get('diagnostics/latest')
  @ApiQuery({ name: 'programId', required: true, type: String })
  @ApiOkResponse({ type: PracticeAttemptDto, nullable: true })
  getLatestDiagnostic(
    @Req() req: AuthenticatedRequest,
    @Query('programId', ParseUUIDPipe) programId: string,
  ): Promise<PracticeAttemptDto | null> {
    return this.practiceAttemptService.getLatestDiagnosticAttempt(
      req.user.id,
      programId,
    );
  }

  @Post('attempts')
  @ApiCreatedResponse({ type: PracticeAttemptDto })
  startAttempt(
    @Req() req: AuthenticatedRequest,
    @Body() dto: StartPracticeAttemptDto,
  ): Promise<PracticeAttemptDto> {
    return this.practiceAttemptService.startAttempt(req.user.id, dto);
  }

  @Get('attempts')
  @ApiQuery({ name: 'programId', required: true, type: String })
  @ApiOkResponse({ type: [PracticeAttemptSummaryDto] })
  listGeneratedAttempts(
    @Req() req: AuthenticatedRequest,
    @Query('programId', ParseUUIDPipe) programId: string,
  ): Promise<PracticeAttemptSummaryDto[]> {
    return this.practiceAttemptService.listGeneratedAttempts(
      req.user.id,
      programId,
    );
  }

  @Get('attempts/:attemptId')
  @ApiOkResponse({ type: PracticeAttemptDto })
  getAttempt(
    @Req() req: AuthenticatedRequest,
    @Param('attemptId', ParseUUIDPipe) attemptId: string,
  ): Promise<PracticeAttemptDto> {
    return this.practiceAttemptService.getAttempt(req.user.id, attemptId);
  }

  @Put('attempts/:attemptId/answers')
  @HttpCode(HttpStatus.NO_CONTENT)
  saveAnswer(
    @Req() req: AuthenticatedRequest,
    @Param('attemptId', ParseUUIDPipe) attemptId: string,
    @Body() dto: SavePracticeAttemptAnswerDto,
  ): Promise<void> {
    return this.practiceAttemptService.saveAnswer(
      req.user.id,
      attemptId,
      dto,
    );
  }

  @Post('attempts/:attemptId/submit')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: PracticeAttemptDto })
  submitAttempt(
    @Req() req: AuthenticatedRequest,
    @Param('attemptId', ParseUUIDPipe) attemptId: string,
    @Body() dto: SubmitPracticeAttemptDto,
  ): Promise<PracticeAttemptDto> {
    return this.practiceAttemptService.submitAttempt(
      req.user.id,
      attemptId,
      dto,
    );
  }
}
