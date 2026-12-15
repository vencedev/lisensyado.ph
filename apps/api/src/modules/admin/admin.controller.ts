import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiConflictResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { AuthorizationService } from '../auth/authorization.service.js';
import {
  RequireCapabilities,
  RequireAnyCapabilities,
  RequireRoles,
  RolesGuard,
} from '../auth/roles.guard.js';
import {
  type AuthenticatedRequest,
  SessionGuard,
} from '../auth/session.guard.js';
import { DRIZZLE_DB } from '../../db/db.module.js';
import type { Database } from '../../db/index.js';
import { ContentService } from '../content/content.service.js';
import { CoursesService } from '../courses/courses.service.js';
import { ExaminationsService } from '../examinations/examinations.service.js';
import {
  AdminExamClassificationDto,
  AdminLeaderboardManagementDto,
  AdminOverviewReportDto,
  AdminUserDto,
  CreateAdminExamDto,
  SetBoardExamDateDto,
  UpdateMultipleSessionLoginDto,
  UpdateExamTypeDto,
  UpdateUserRoleDto,
} from './admin.dto.js';
import { AdminReportService } from './admin-report.service.js';
import { LeaderboardSeasonDto } from '../progress/progress.dto.js';
import { ProgressService } from '../progress/progress.service.js';
import { UsersService } from '../users/users.service.js';
import {
  ProgramChangeRequestDto,
  RejectProgramChangeRequestDto,
} from '../courses/courses.dto.js';

@ApiTags('admin')
@ApiCookieAuth('session')
@UseGuards(SessionGuard, RolesGuard)
@Controller('admin')
export class AdminController {
  constructor(
    private readonly usersService: UsersService,
    private readonly progressService: ProgressService,
    private readonly examinationsService: ExaminationsService,
    private readonly coursesService: CoursesService,
    private readonly contentService: ContentService,
    @Inject(DRIZZLE_DB) private readonly db: Database | null,
    private readonly adminReportService?: AdminReportService,
    private readonly authorizationService?: AuthorizationService,
  ) {}

  // route: GET /admin/overview/report -> Admin or Staff Role -> role-scoped AdminOverviewReportDto
  @Get('overview/report')
  @ApiQuery({ name: 'staffRoleId', required: false, type: String })
  @ApiOkResponse({ type: AdminOverviewReportDto })
  async getOverviewReport(
    @Req() req: AuthenticatedRequest,
    @Query('staffRoleId') staffRoleId?: string,
  ): Promise<AdminOverviewReportDto> {
    if (!this.adminReportService) {
      throw new ServiceUnavailableException('Report service unavailable');
    }
    const isAdmin = req.user.role === 'admin';
    if (!staffRoleId && isAdmin) {
      return this.adminReportService.getOverviewReport();
    }
    if (!this.authorizationService) {
      throw new ServiceUnavailableException('Authorization service unavailable');
    }
    const portalAccess = await this.authorizationService.getPortalAccess(
      req.user.id,
      req.user.role,
    );
    const staffRole = staffRoleId
      ? portalAccess.staffRoles.find((role) => role.id === staffRoleId)
      : portalAccess.staffRoles[0];
    if (!staffRole) {
      throw new ForbiddenException(
        'Staff role access is required for this overview',
      );
    }
    return this.adminReportService.getOverviewReport({ staffRole });
  }

  // route: GET /admin/users -> SessionGuard + RolesGuard('admin') -> UsersService.listUsers -> 200 AdminUserDto[]
  @Get('users')
  @RequireAnyCapabilities('users.view', 'users.manage_sessions')
  @ApiOkResponse({ type: [AdminUserDto] })
  listUsers(): Promise<AdminUserDto[]> {
    return this.usersService.listUsers();
  }

  @Get('program-change-requests')
  @RequireAnyCapabilities('program_changes.view', 'program_changes.decide')
  @ApiOkResponse({ type: [ProgramChangeRequestDto] })
  listProgramChangeRequests(): Promise<ProgramChangeRequestDto[]> {
    return this.coursesService.listProgramChangeRequests();
  }

  @Post('program-change-requests/:requestId/approve')
  @RequireCapabilities('program_changes.decide')
  @ApiOkResponse({ type: ProgramChangeRequestDto })
  approveProgramChangeRequest(
    @Req() req: AuthenticatedRequest,
    @Param('requestId', ParseUUIDPipe) requestId: string,
  ): Promise<ProgramChangeRequestDto> {
    return this.coursesService.approveProgramChangeRequest(
      requestId,
      req.user.id,
    );
  }

  @Post('program-change-requests/:requestId/reject')
  @RequireCapabilities('program_changes.decide')
  @ApiOkResponse({ type: ProgramChangeRequestDto })
  rejectProgramChangeRequest(
    @Req() req: AuthenticatedRequest,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() dto: RejectProgramChangeRequestDto,
  ): Promise<ProgramChangeRequestDto> {
    return this.coursesService.rejectProgramChangeRequest(
      requestId,
      req.user.id,
      dto.reason,
    );
  }

  // route: PATCH /admin/users/multi-device-login -> Admin role -> updates selected users' future sign-in policy
  @Patch('users/multi-device-login')
  @RequireCapabilities('users.manage_sessions')
  @ApiOkResponse({ type: [AdminUserDto] })
  updateMultipleSessionLogin(
    @Body() dto: UpdateMultipleSessionLoginDto,
  ): Promise<AdminUserDto[]> {
    return this.usersService.updateMultipleSessionLogin(
      dto.userIds,
      dto.allowMultipleSessions,
    );
  }

  // route: DELETE /admin/programs/:programId/subjects/:subjectId -> Admin -> deletes an empty Topic
  @Delete('programs/:programId/subjects/:subjectId')
  @RequireCapabilities('courses.manage_topics')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiConflictResponse({
    description: 'Topic contains content or child Topics and cannot be deleted',
  })
  async deleteTopic(
    @Param('programId', ParseUUIDPipe) programId: string,
    @Param('subjectId', ParseUUIDPipe) subjectId: string,
  ): Promise<void> {
    if (!this.db) {
      throw new ServiceUnavailableException('Database is not configured');
    }
    await this.db.transaction(async (tx) => {
      await this.coursesService.lockSubjectForDeletion(
        tx,
        programId,
        subjectId,
      );
      await this.coursesService.assertSubjectHasNoChildren(
        tx,
        programId,
        subjectId,
      );
      await this.contentService.assertSubjectHasNoContent(tx, subjectId);
      await this.coursesService.deleteSubjectInTransaction(
        tx,
        programId,
        subjectId,
      );
    });
  }

  // route: PATCH /admin/users/:userId/role -> SessionGuard + RolesGuard('admin') -> prevent self-demotion -> UsersService.updateRole -> 200 AdminUserDto
  @Patch('users/:userId/role')
  @RequireRoles('admin')
  @ApiOkResponse({ type: AdminUserDto })
  async updateUserRole(
    @Req() req: AuthenticatedRequest,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: UpdateUserRoleDto,
  ): Promise<AdminUserDto> {
    if (req.user.id === userId && dto.role !== 'admin') {
      throw new BadRequestException('Cannot remove your own admin role');
    }
    const updated = await this.usersService.updateRole(userId, dto.role);
    if (!updated) {
      throw new NotFoundException('User not found');
    }
    return updated;
  }

  // route: GET /admin/programs/:programId/leaderboard-management -> Admin role -> 200 AdminLeaderboardManagementDto
  @Get('programs/:programId/leaderboard-management')
  @RequireAnyCapabilities(
    'leaderboards.view',
    'leaderboards.manage_schedule',
    'exams.manage_classifications',
  )
  @ApiOkResponse({ type: AdminLeaderboardManagementDto })
  async getLeaderboardManagement(
    @Param('programId', ParseUUIDPipe) programId: string,
  ): Promise<AdminLeaderboardManagementDto> {
    const [currentSeason, exams] = await Promise.all([
      this.progressService.getCurrentProgramSeason(programId),
      this.examinationsService.listExamClassifications(programId),
    ]);
    return { currentSeason, exams };
  }

  // route: POST /admin/programs/:programId/leaderboard-seasons -> Admin role -> starts a new season
  @Post('programs/:programId/leaderboard-seasons')
  @RequireCapabilities('leaderboards.manage_schedule')
  @ApiOkResponse({ type: LeaderboardSeasonDto })
  createLeaderboardSeason(
    @Req() req: AuthenticatedRequest,
    @Param('programId', ParseUUIDPipe) programId: string,
    @Body() dto: SetBoardExamDateDto,
  ) {
    return this.progressService.createProgramSeason(
      programId,
      dto.boardExamDate,
      req.user.id,
    );
  }

  // route: PATCH /admin/programs/:programId/leaderboard-seasons/current -> Admin role -> corrects date without resetting season
  @Patch('programs/:programId/leaderboard-seasons/current')
  @RequireCapabilities('leaderboards.manage_schedule')
  @ApiOkResponse({ type: LeaderboardSeasonDto })
  correctCurrentLeaderboardSchedule(
    @Param('programId', ParseUUIDPipe) programId: string,
    @Body() dto: SetBoardExamDateDto,
  ) {
    return this.progressService.correctCurrentProgramSchedule(
      programId,
      dto.boardExamDate,
    );
  }

  // route: PATCH /admin/exams/:examId/type -> Admin role -> updates exam classification
  @Patch('exams/:examId/type')
  @RequireCapabilities('exams.manage_classifications')
  @ApiOkResponse({ type: AdminExamClassificationDto })
  updateExamType(
    @Param('examId', ParseUUIDPipe) examId: string,
    @Body() dto: UpdateExamTypeDto,
  ) {
    return this.examinationsService.setExamType(examId, dto.examType);
  }

  // route: POST /admin/programs/:programId/exams -> Admin or assigned role -> creates a mock board / evaluation exam
  @Post('programs/:programId/exams')
  @RequireAnyCapabilities(
    'exams.manage_mock_boards',
    'exams.manage_classifications',
  )
  @ApiOkResponse({ type: AdminExamClassificationDto })
  createProgramExam(
    @Param('programId', ParseUUIDPipe) programId: string,
    @Body() dto: CreateAdminExamDto,
  ): Promise<AdminExamClassificationDto> {
    return this.examinationsService.createProgramExam(programId, {
      title: dto.title,
      description: dto.description,
      durationMinutes: dto.durationMinutes,
      examType: dto.examType ?? 'mock_board',
      isFreePreview: dto.isFreePreview,
      isPublished: dto.isPublished,
      questionIds: dto.questionIds,
    });
  }
}
