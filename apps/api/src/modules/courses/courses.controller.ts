import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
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
  OnboardingDto,
  ProgramDto,
  ProgramRegistrationDto,
  RegisterProgramDto,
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
