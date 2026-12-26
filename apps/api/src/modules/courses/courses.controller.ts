import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  type AuthenticatedRequest,
  SessionGuard,
} from '../auth/session.guard.js';
import { RequireCapabilities, RolesGuard } from '../auth/roles.guard.js';
import {
  CreateProgramDto,
  ImportProgramExamJsonDto,
  RequestProgramChangeDto,
  ProgramChangeRequestDto,
  CreateSubjectDto,
  OnboardingDto,
  ProgramDto,
  ProgramRegistrationDto,
  ReorderSubjectsDto,
  RegisterProgramDto,
  SubjectDto,
  UpdateProgramExamInfoDto,
  UpdateSubjectDto,
} from './courses.dto.js';
import { CoursesService } from './courses.service.js';

@ApiTags('programs')
@Controller('programs')
export class CoursesController {
  constructor(private readonly coursesService: CoursesService) {}

  // route: GET /programs -> query active programs + subjects -> 200 ProgramDto[]
  @Get()
  @ApiOkResponse({ type: [ProgramDto] })
  listPrograms(): Promise<ProgramDto[]> {
    return this.coursesService.listPrograms();
  }

  @Post()
  @UseGuards(SessionGuard, RolesGuard)
  @RequireCapabilities('courses.manage_programs')
  @ApiCookieAuth('session')
  @ApiCreatedResponse({ type: ProgramDto })
  createProgram(@Body() dto: CreateProgramDto): Promise<ProgramDto> {
    return this.coursesService.createProgram(dto);
  }

  // route: PATCH /programs/:programId/exam-requirements -> Admin -> update exam guidelines & coverage -> 200 ProgramDto
  @Patch(':programId/exam-requirements')
  @UseGuards(SessionGuard, RolesGuard)
  @RequireCapabilities('courses.manage_programs')
  @ApiCookieAuth('session')
  @ApiOkResponse({ type: ProgramDto })
  updateProgramExamInfo(
    @Param('programId', ParseUUIDPipe) programId: string,
    @Body() dto: UpdateProgramExamInfoDto,
  ): Promise<ProgramDto> {
    return this.coursesService.updateProgramExamInfo(programId, dto);
  }

  // route: POST /programs/:programId/exam-program-json -> Admin -> import PRC exam program JSON -> 200 ProgramDto
  @Post(':programId/exam-program-json')
  @UseGuards(SessionGuard, RolesGuard)
  @RequireCapabilities('courses.manage_programs')
  @ApiCookieAuth('session')
  @ApiOkResponse({ type: ProgramDto })
  importProgramExamJson(
    @Param('programId', ParseUUIDPipe) programId: string,
    @Body() dto: ImportProgramExamJsonDto,
  ): Promise<ProgramDto> {
    return this.coursesService.importProgramExamJson(programId, dto);
  }

  // route: POST /programs/:programId/subjects -> Admin -> create Subject -> 201 SubjectDto
  @Post(':programId/subjects')
  @UseGuards(SessionGuard, RolesGuard)
  @RequireCapabilities('courses.manage_topics')
  @ApiCookieAuth('session')
  @ApiCreatedResponse({ type: SubjectDto })
  createSubject(
    @Param('programId', ParseUUIDPipe) programId: string,
    @Body() dto: CreateSubjectDto,
  ): Promise<SubjectDto> {
    return this.coursesService.createSubject(programId, dto);
  }

  @Patch(':programId/subjects/order')
  @UseGuards(SessionGuard, RolesGuard)
  @RequireCapabilities('courses.manage_topics')
  @ApiCookieAuth('session')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  reorderSubjects(
    @Param('programId', ParseUUIDPipe) programId: string,
    @Body() dto: ReorderSubjectsDto,
  ): Promise<void> {
    return this.coursesService.reorderSubjects(
      programId,
      dto.parentId ?? null,
      dto.subjectIds,
    );
  }

  // route: PATCH /programs/:programId/subjects/:subjectId -> Admin -> update Topic details -> 200 SubjectDto
  @Patch(':programId/subjects/:subjectId')
  @UseGuards(SessionGuard, RolesGuard)
  @RequireCapabilities('courses.manage_topics')
  @ApiCookieAuth('session')
  @ApiOkResponse({ type: SubjectDto })
  updateSubject(
    @Param('programId', ParseUUIDPipe) programId: string,
    @Param('subjectId', ParseUUIDPipe) subjectId: string,
    @Body() dto: UpdateSubjectDto,
  ): Promise<SubjectDto> {
    return this.coursesService.updateSubject(programId, subjectId, dto);
  }

  // route: GET /programs/registrations -> SessionGuard -> query user registrations -> 200 ProgramRegistrationDto[]
  @Get('registrations')
  @UseGuards(SessionGuard)
  @ApiCookieAuth('session')
  @ApiOkResponse({ type: [ProgramRegistrationDto] })
  listMyRegistrations(
    @Req() req: AuthenticatedRequest,
  ): Promise<ProgramRegistrationDto[]> {
    return this.coursesService.listMyRegistrations(req.user.id);
  }

  @Get('change-requests/me')
  @UseGuards(SessionGuard)
  @ApiCookieAuth('session')
  @ApiOkResponse({ type: [ProgramChangeRequestDto] })
  listMyProgramChangeRequests(
    @Req() req: AuthenticatedRequest,
  ): Promise<ProgramChangeRequestDto[]> {
    return this.coursesService.listMyProgramChangeRequests(req.user.id);
  }

  @Post('change-requests')
  @UseGuards(SessionGuard)
  @ApiCookieAuth('session')
  @ApiCreatedResponse({ type: ProgramChangeRequestDto })
  requestProgramChange(
    @Req() req: AuthenticatedRequest,
    @Body() dto: RequestProgramChangeDto,
  ): Promise<ProgramChangeRequestDto> {
    return this.coursesService.requestProgramChange(
      req.user.id,
      dto.programId,
      dto.targetExamDate,
    );
  }

  // route: POST /programs/registrations -> SessionGuard -> validate UUID -> idempotent insert -> 201 ProgramRegistrationDto
  @Post('registrations')
  @UseGuards(SessionGuard)
  @ApiCookieAuth('session')
  @ApiCreatedResponse({ type: ProgramRegistrationDto })
  registerForProgram(
    @Req() req: AuthenticatedRequest,
    @Body() dto: RegisterProgramDto,
  ): Promise<ProgramRegistrationDto> {
    return this.coursesService.registerForProgram(req.user.id, dto.programId);
  }

  // route: DELETE /programs/registrations/:programId -> SessionGuard -> delete registration -> 204
  @Delete('registrations/:programId')
  @UseGuards(SessionGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth('session')
  unregisterFromProgram(
    @Req() req: AuthenticatedRequest,
    @Param('programId', ParseUUIDPipe) programId: string,
  ): Promise<void> {
    return this.coursesService.unregisterFromProgram(req.user.id, programId);
  }

  // route: POST /programs/onboarding -> SessionGuard -> register programs + save targetExamDate -> 200 ProgramRegistrationDto[]
  @Post('onboarding')
  @UseGuards(SessionGuard)
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth('session')
  @ApiOkResponse({ type: [ProgramRegistrationDto] })
  completeOnboarding(
    @Req() req: AuthenticatedRequest,
    @Body() dto: OnboardingDto,
  ): Promise<ProgramRegistrationDto[]> {
    return this.coursesService.completeOnboarding(
      req.user.id,
      dto.programIds,
      dto.targetExamDate,
    );
  }
}
