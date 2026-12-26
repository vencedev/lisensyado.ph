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
  Optional,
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
  ApiBadRequestResponse,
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
  AdminChangeUserProgramDto,
  AdminExamClassificationDto,
  AdminLeaderboardManagementDto,
  AdminOverviewReportDto,
  AdminSubscriptionRevocationDto,
  AdminUserDto,
  CreateAdminExamDto,
  SetBoardExamDateDto,
  UpdateMultipleSessionLoginDto,
  UpdateExamTypeDto,
  UpdateExamXpAwardDto,
  UpdateUserRoleDto,
  UpdateUserStatusDto,
} from './admin.dto.js';
import { GrantSubscriptionDto } from '../payments/payments.dto.js';
import { AdminReportService } from './admin-report.service.js';
import { LeaderboardSeasonDto, XpRewardsDto } from '../progress/progress.dto.js';
import { ProgressService } from '../progress/progress.service.js';
import { AuthService } from '../auth/auth.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { UsersService } from '../users/users.service.js';
import { TimeSessionService } from '../learning/time-session.service.js';
import {
  ProgramChangeRequestDto,
  ProgramRegistrationDto,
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
    @Optional() private readonly authService?: AuthService,
    @Optional() private readonly paymentsService?: PaymentsService,
    @Optional() private readonly timeSessionService?: TimeSessionService,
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
      throw new ServiceUnavailableException(
        'Authorization service unavailable',
      );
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

  @Patch('users/:userId/status')
  @RequireRoles('admin')
  @ApiOkResponse({ type: AdminUserDto })
  @ApiBadRequestResponse({
    description: 'An Admin cannot ban their own account',
  })
  @ApiConflictResponse({ description: 'Cannot ban the last active Admin' })
  async updateUserStatus(
    @Req() req: AuthenticatedRequest,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: UpdateUserStatusDto,
  ): Promise<AdminUserDto> {
    if (!dto.isActive && req.user.id === userId) {
      throw new BadRequestException('Cannot ban your own account');
    }
    if (!dto.isActive && !this.authService) {
      throw new ServiceUnavailableException(
        'Authentication service unavailable',
      );
    }
    const updated = await this.usersService.updateActiveStatus(
      userId,
      dto.isActive,
    );
    if (!updated) {
      throw new NotFoundException('User not found');
    }
    if (!dto.isActive) {
      await this.authService?.revokeUserSessions(userId);
    }
    return updated;
  }

  @Delete('users/:userId')
  @RequireRoles('admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiBadRequestResponse({
    description: 'An Admin cannot delete their own account',
  })
  @ApiConflictResponse({ description: 'Cannot delete the last active Admin' })
  async deleteUserAccount(
    @Req() req: AuthenticatedRequest,
    @Param('userId', ParseUUIDPipe) userId: string,
  ): Promise<void> {
    if (req.user.id === userId) {
      throw new BadRequestException('Cannot delete your own account');
    }
    if (!this.authService) {
      throw new ServiceUnavailableException(
        'Authentication service unavailable',
      );
    }
    if (!this.paymentsService) {
      throw new ServiceUnavailableException('Payments service unavailable');
    }
    if (!this.timeSessionService) {
      throw new ServiceUnavailableException('Learning service unavailable');
    }
    if (!(await this.usersService.findById(userId))) {
      throw new NotFoundException('User not found');
    }

    await this.authService.revokeUserSessions(userId);
    await this.timeSessionService.clearRuntimeStateForAccountDeletion(userId);
    await this.paymentsService.deleteAccountProofImages(userId);
    await this.usersService.deleteAccountAvatar(userId);
    await this.usersService.deleteAccount(userId);
  }

  @Post('users/:userId/subscriptions')
  @RequireRoles('admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiBadRequestResponse({
    description: 'Subscriptions can only be granted to Reviewees',
  })
  async grantUserSubscription(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: GrantSubscriptionDto,
  ): Promise<void> {
    if (!this.paymentsService) {
      throw new ServiceUnavailableException('Payments service unavailable');
    }
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    if (user.role !== 'reviewee') {
      throw new BadRequestException(
        'Subscriptions can only be granted to Reviewees',
      );
    }
    await this.paymentsService.grantSubscriptionToUser(userId, dto.planId);
  }

  @Delete('users/:userId/subscriptions')
  @RequireRoles('admin')
  @ApiOkResponse({ type: AdminSubscriptionRevocationDto })
  async revokeUserSubscriptions(
    @Param('userId', ParseUUIDPipe) userId: string,
  ): Promise<AdminSubscriptionRevocationDto> {
    if (!this.paymentsService) {
      throw new ServiceUnavailableException('Payments service unavailable');
    }
    if (!(await this.usersService.findById(userId))) {
      throw new NotFoundException('User not found');
    }
    return {
      userId,
      revokedCount:
        await this.paymentsService.revokeActiveSubscriptionsForUser(userId),
    };
  }

  @Patch('users/:userId/program')
  @RequireRoles('admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiBadRequestResponse({
    description: 'Programs can only be changed for Reviewees',
  })
  async changeUserProgram(
    @Req() req: AuthenticatedRequest,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: AdminChangeUserProgramDto,
  ): Promise<void> {
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    if (user.role !== 'reviewee') {
      throw new BadRequestException(
        'Programs can only be changed for Reviewees',
      );
    }
    await this.coursesService.adminChangeUserProgram(
      userId,
      dto.programId,
      dto.targetExamDate,
      req.user.id,
    );
  }

  @Get('users/:userId/programs')
  @RequireRoles('admin')
  @ApiOkResponse({ type: [ProgramRegistrationDto] })
  async listUserProgramRegistrations(
    @Param('userId', ParseUUIDPipe) userId: string,
  ): Promise<ProgramRegistrationDto[]> {
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    if (user.role !== 'reviewee') {
      throw new BadRequestException(
        'Programs can only be viewed for Reviewees',
      );
    }
    return this.coursesService.listMyRegistrations(userId);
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
    const [currentSeason, exams, rewards] = await Promise.all([
      this.progressService.getCurrentProgramSeason(programId),
      this.examinationsService.listExamClassifications(programId),
      this.progressService.getXpRewards(programId),
    ]);
    return { currentSeason, exams, rewards };
  }

  // route: PATCH /admin/programs/:programId/xp-rewards -> Admin -> replace program scoring rules
  @Patch('programs/:programId/xp-rewards')
  @RequireRoles('admin')
  @ApiOkResponse({ type: XpRewardsDto })
  updateXpRewards(
    @Param('programId', ParseUUIDPipe) programId: string,
    @Body() dto: XpRewardsDto,
  ) {
    return this.progressService.updateXpRewards(programId, dto);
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

  @Patch('exams/:examId/xp-award')
  @RequireCapabilities('exams.manage_classifications')
  @ApiOkResponse({ type: AdminExamClassificationDto })
  updateExamXpAward(
    @Param('examId', ParseUUIDPipe) examId: string,
    @Body() dto: UpdateExamXpAwardDto,
  ) {
    return this.examinationsService.setExamXpAward(examId, dto.xpAward);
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
      xpAward: dto.xpAward,
      isFreePreview: dto.isFreePreview,
      isPublished: dto.isPublished,
      questionIds: dto.questionIds,
    });
  }
}
