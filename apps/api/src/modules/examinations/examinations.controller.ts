import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  type AuthenticatedRequest,
  SessionGuard,
} from '../auth/session.guard.js';
import {
  ExamAttemptDetailDto,
  ExamDiagnosticDto,
  ProgramExamsDto,
  ReadinessStatusDto,
  SaveExamAnswerDto,
} from './examinations.dto.js';
import { ExaminationsService } from './examinations.service.js';

@ApiTags('exams')
@ApiCookieAuth('session')
@UseGuards(SessionGuard)
@Controller('exams')
export class ExaminationsController {
  constructor(private readonly examinationsService: ExaminationsService) {}

  // route: GET /exams/programs/:programId -> SessionGuard -> published exams + recent attempts -> 200 ProgramExamsDto
  @Get('programs/:programId')
  @ApiOkResponse({ type: ProgramExamsDto })
  listProgramExams(
    @Req() req: AuthenticatedRequest,
    @Param('programId', ParseUUIDPipe) programId: string,
  ): Promise<ProgramExamsDto> {
    return this.examinationsService.listProgramExams(req.user.id, programId);
  }

  // route: GET /exams/programs/:programId/readiness-status -> SessionGuard -> read-only diagnosis status -> 200 ReadinessStatusDto
  @Get('programs/:programId/readiness-status')
  @ApiOkResponse({ type: ReadinessStatusDto })
  getReadinessStatus(
    @Req() req: AuthenticatedRequest,
    @Param('programId', ParseUUIDPipe) programId: string,
  ): Promise<ReadinessStatusDto> {
    return this.examinationsService.getReadinessStatus(req.user.id, programId);
  }

  // route: POST /exams/:examId/attempts -> SessionGuard -> snapshot questions in tx -> 201 ExamAttemptDetailDto
  @Post(':examId/attempts')
  @ApiCreatedResponse({ type: ExamAttemptDetailDto })
  startAttempt(
    @Req() req: AuthenticatedRequest,
    @Param('examId', ParseUUIDPipe) examId: string,
  ): Promise<ExamAttemptDetailDto> {
    return this.examinationsService.startAttempt(req.user.id, examId);
  }

  // route: GET /exams/attempts/:attemptId -> SessionGuard -> check ownership/expiry -> 200 ExamAttemptDetailDto
  @Get('attempts/:attemptId')
  @ApiOkResponse({ type: ExamAttemptDetailDto })
  getAttempt(
    @Req() req: AuthenticatedRequest,
    @Param('attemptId', ParseUUIDPipe) attemptId: string,
  ): Promise<ExamAttemptDetailDto> {
    return this.examinationsService.getAttempt(req.user.id, attemptId);
  }

  // route: PUT /exams/attempts/:attemptId/answers -> SessionGuard -> verify in_progress & deadline -> save answer -> 204
  @Put('attempts/:attemptId/answers')
  @HttpCode(HttpStatus.NO_CONTENT)
  saveAnswer(
    @Req() req: AuthenticatedRequest,
    @Param('attemptId', ParseUUIDPipe) attemptId: string,
    @Body() dto: SaveExamAnswerDto,
  ): Promise<void> {
    return this.examinationsService.saveAnswer(
      req.user.id,
      attemptId,
      dto.questionId,
      dto.answer,
    );
  }

  // route: POST /exams/attempts/:attemptId/submit -> SessionGuard -> idempotent tx grade + subject breakdown -> 200 ExamAttemptDetailDto
  @Post('attempts/:attemptId/submit')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: ExamAttemptDetailDto })
  submitAttempt(
    @Req() req: AuthenticatedRequest,
    @Param('attemptId', ParseUUIDPipe) attemptId: string,
  ): Promise<ExamAttemptDetailDto> {
    return this.examinationsService.submitAttempt(req.user.id, attemptId);
  }

  // route: GET /exams/attempts/:attemptId/diagnostic -> SessionGuard -> diagnostic breakdown & trend -> 200 ExamDiagnosticDto
  @Get('attempts/:attemptId/diagnostic')
  @ApiOkResponse({ type: ExamDiagnosticDto })
  getAttemptDiagnostic(
    @Req() req: AuthenticatedRequest,
    @Param('attemptId', ParseUUIDPipe) attemptId: string,
  ): Promise<ExamDiagnosticDto> {
    return this.examinationsService.getAttemptDiagnostic(
      req.user.id,
      attemptId,
    );
  }
}
