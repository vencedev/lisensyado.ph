import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { RequireRoles, RolesGuard } from '../auth/roles.guard.js';
import {
  type AuthenticatedRequest,
  SessionGuard,
} from '../auth/session.guard.js';
import { ExaminationsService } from '../examinations/examinations.service.js';
import {
  AdminExamClassificationDto,
  AdminLeaderboardManagementDto,
  AdminUserDto,
  SetBoardExamDateDto,
  UpdateExamTypeDto,
  UpdateUserRoleDto,
} from './admin.dto.js';
import { LeaderboardSeasonDto } from '../progress/progress.dto.js';
import { ProgressService } from '../progress/progress.service.js';
import { UsersService } from '../users/users.service.js';

@ApiTags('admin')
@ApiCookieAuth('session')
@UseGuards(SessionGuard, RolesGuard)
@RequireRoles('admin')
@Controller('admin')
export class AdminController {
  constructor(
    private readonly usersService: UsersService,
    private readonly progressService: ProgressService,
    private readonly examinationsService: ExaminationsService,
  ) {}

  // route: GET /admin/users -> SessionGuard + RolesGuard('admin') -> UsersService.listUsers -> 200 AdminUserDto[]
  @Get('users')
  @ApiOkResponse({ type: [AdminUserDto] })
  listUsers(): Promise<AdminUserDto[]> {
    return this.usersService.listUsers();
  }

  // route: PATCH /admin/users/:userId/role -> SessionGuard + RolesGuard('admin') -> prevent self-demotion -> UsersService.updateRole -> 200 AdminUserDto
  @Patch('users/:userId/role')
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
  @ApiOkResponse({ type: AdminExamClassificationDto })
  updateExamType(
    @Param('examId', ParseUUIDPipe) examId: string,
    @Body() dto: UpdateExamTypeDto,
  ) {
    return this.examinationsService.setExamType(examId, dto.examType);
  }
}
