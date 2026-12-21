import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Patch,
  Delete,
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
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { RequireCapabilities, RolesGuard } from '../auth/roles.guard.js';
import {
  type AuthenticatedRequest,
  SessionGuard,
} from '../auth/session.guard.js';
import { AdminProgramBoardExamDateDto } from './admin.dto.js';
import { ProgressService } from '../progress/progress.service.js';
import {
  CreateSubscriptionPlanDto,
  SubscriptionPlanDto,
  UpdateSubscriptionPlanDto,
} from '../payments/payments.dto.js';
import { PaymentsService } from '../payments/payments.service.js';

@ApiTags('admin')
@ApiCookieAuth('session')
@UseGuards(SessionGuard, RolesGuard)
@Controller('admin/payments')
export class AdminPaymentsController {
  constructor(
    private readonly paymentsService: PaymentsService,
    private readonly progressService: ProgressService,
  ) {}

  @Get('programs/:programId/board-exam-date')
  @RequireCapabilities('payments.manage_plans')
  @ApiOkResponse({ type: AdminProgramBoardExamDateDto })
  async getBoardExamDate(
    @Param('programId', ParseUUIDPipe) programId: string,
  ): Promise<AdminProgramBoardExamDateDto> {
    const season =
      await this.progressService.getCurrentProgramSeason(programId);
    return { boardExamDate: season?.boardExamDate ?? null };
  }

  @Post('plans')
  @RequireCapabilities('payments.manage_plans')
  @ApiCreatedResponse({ type: SubscriptionPlanDto })
  async createPlan(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateSubscriptionPlanDto,
  ): Promise<SubscriptionPlanDto> {
    let boardExamDate: string | null = null;
    if (dto.durationType === 'seasonal') {
      const season = await this.progressService.getCurrentProgramSeason(
        dto.programId,
      );
      if (!season) {
        throw new BadRequestException(
          'Set a Board Exam date for this Program before creating a seasonal plan',
        );
      }
      boardExamDate = season.boardExamDate;
    }

    return this.paymentsService.createPlan(
      req.user.id,
      req.user.role,
      dto,
      boardExamDate,
    );
  }

  @Patch('plans/:planId')
  @RequireCapabilities('payments.manage_plans')
  @ApiOkResponse({ type: SubscriptionPlanDto })
  async updatePlan(
    @Req() req: AuthenticatedRequest,
    @Param('planId', ParseUUIDPipe) planId: string,
    @Body() dto: UpdateSubscriptionPlanDto,
  ): Promise<SubscriptionPlanDto> {
    const boardExamDate =
      dto.durationType === 'seasonal'
        ? (await this.progressService.getCurrentProgramSeason(dto.programId))
            ?.boardExamDate
        : null;

    return this.paymentsService.updatePlan(
      req.user.id,
      req.user.role,
      planId,
      dto,
      boardExamDate ?? null,
    );
  }

  @Delete('plans/:planId')
  @RequireCapabilities('payments.manage_plans')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  async deletePlan(
    @Req() req: AuthenticatedRequest,
    @Param('planId', ParseUUIDPipe) planId: string,
  ): Promise<void> {
    await this.paymentsService.deactivatePlan(
      req.user.id,
      req.user.role,
      planId,
    );
  }
}
