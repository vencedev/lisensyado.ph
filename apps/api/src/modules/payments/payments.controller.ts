import {
  Body,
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
  RequireAnyCapabilities,
  RequireCapabilities,
  RolesGuard,
} from '../auth/roles.guard.js';
import {
  AdminPaymentProofDto,
  AdminSupportThreadSummaryDto,
  PlanImageUploadRequestDto,
  PlanImageUploadUrlDto,
  ProofUploadRequestDto,
  ProofUploadUrlDto,
  ReviewPaymentProofDto,
  SendSupportMessageDto,
  SubmitPaymentProofDto,
  SubscriptionDto,
  SubscriptionPlanDto,
  SupportThreadDto,
} from './payments.dto.js';
import { PaymentsService } from './payments.service.js';

@ApiTags('payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  // route: GET /payments/plans -> query active subscription plans -> 200 SubscriptionPlanDto[]
  @Get('plans')
  @ApiQuery({ name: 'programId', required: false })
  @ApiOkResponse({ type: [SubscriptionPlanDto] })
  listPlans(
    @Query('programId') programId?: string,
  ): Promise<SubscriptionPlanDto[]> {
    return this.paymentsService.listPlans(programId);
  }

  // route: POST /payments/admin/plans/image-upload-url -> SessionGuard + payments.manage_plans -> 201 PlanImageUploadUrlDto
  @Post('admin/plans/image-upload-url')
  @UseGuards(SessionGuard, RolesGuard)
  @RequireCapabilities('payments.manage_plans')
  @ApiCookieAuth('session')
  @ApiCreatedResponse({ type: PlanImageUploadUrlDto })
  createPlanImageUploadUrl(
    @Req() req: AuthenticatedRequest,
    @Body() dto: PlanImageUploadRequestDto,
  ): Promise<PlanImageUploadUrlDto> {
    return this.paymentsService.createPlanImageUploadUrl(
      req.user.id,
      req.user.role,
      dto,
    );
  }

  // route: GET /payments/subscriptions -> SessionGuard -> query user subscriptions -> 200 SubscriptionDto[]
  @Get('subscriptions')
  @UseGuards(SessionGuard)
  @ApiCookieAuth('session')
  @ApiOkResponse({ type: [SubscriptionDto] })
  listMySubscriptions(
    @Req() req: AuthenticatedRequest,
  ): Promise<SubscriptionDto[]> {
    return this.paymentsService.listMySubscriptions(req.user.id);
  }

  // route: GET /payments/support-chat -> SessionGuard -> ensure 1-on-1 thread -> presign proof URLs -> 200 SupportThreadDto
  @Get('support-chat')
  @UseGuards(SessionGuard)
  @ApiCookieAuth('session')
  @ApiOkResponse({ type: SupportThreadDto })
  getMySupportThread(
    @Req() req: AuthenticatedRequest,
  ): Promise<SupportThreadDto> {
    return this.paymentsService.getMySupportThread(req.user.id);
  }

  // route: POST /payments/support-chat/messages -> SessionGuard -> tx insert message -> 204
  @Post('support-chat/messages')
  @UseGuards(SessionGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth('session')
  sendSupportMessage(
    @Req() req: AuthenticatedRequest,
    @Body() dto: SendSupportMessageDto,
  ): Promise<void> {
    return this.paymentsService.sendSupportMessage(
      req.user.id,
      req.user.role,
      dto.body,
    );
  }

  // route: POST /payments/support-chat/proof-upload-url -> SessionGuard -> validate MIME -> R2 presigned PUT -> 201 ProofUploadUrlDto
  @Post('support-chat/proof-upload-url')
  @UseGuards(SessionGuard)
  @ApiCookieAuth('session')
  @ApiCreatedResponse({ type: ProofUploadUrlDto })
  createProofUploadUrl(
    @Req() req: AuthenticatedRequest,
    @Body() dto: ProofUploadRequestDto,
  ): Promise<ProofUploadUrlDto> {
    return this.paymentsService.createProofUploadUrl(
      req.user.id,
      dto.contentType,
      dto.contentLength,
    );
  }

  // route: POST /payments/support-chat/proofs -> SessionGuard -> tx insert message + pending proof -> 204
  @Post('support-chat/proofs')
  @UseGuards(SessionGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth('session')
  submitPaymentProof(
    @Req() req: AuthenticatedRequest,
    @Body() dto: SubmitPaymentProofDto,
  ): Promise<void> {
    return this.paymentsService.submitPaymentProof(
      req.user.id,
      dto.planId,
      dto.objectKey,
      dto.note,
    );
  }

  // route: GET /payments/admin/proofs -> SessionGuard + admin role -> list proofs with presigned GET URLs -> 200
  @Get('admin/proofs')
  @UseGuards(SessionGuard, RolesGuard)
  @RequireAnyCapabilities('payments.view_proofs', 'payments.review_proofs')
  @ApiCookieAuth('session')
  @ApiOkResponse({ type: [AdminPaymentProofDto] })
  listAdminProofs(
    @Req() req: AuthenticatedRequest,
  ): Promise<AdminPaymentProofDto[]> {
    return this.paymentsService.listAdminProofs(req.user.id, req.user.role);
  }

  // route: POST /payments/admin/proofs/:proofId/decision -> SessionGuard + admin role -> tx approve/reject + activate subscription -> 204
  @Post('admin/proofs/:proofId/decision')
  @UseGuards(SessionGuard, RolesGuard)
  @RequireCapabilities('payments.review_proofs')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth('session')
  reviewProof(
    @Req() req: AuthenticatedRequest,
    @Param('proofId', ParseUUIDPipe) proofId: string,
    @Body() dto: ReviewPaymentProofDto,
  ): Promise<void> {
    return this.paymentsService.reviewProof(
      req.user.id,
      req.user.role,
      proofId,
      dto.decision,
      dto.note,
    );
  }

  // route: GET /payments/admin/threads -> SessionGuard + admin role -> list reviewee support threads -> 200
  @Get('admin/threads')
  @UseGuards(SessionGuard, RolesGuard)
  @RequireAnyCapabilities('support.view_threads', 'support.reply')
  @ApiCookieAuth('session')
  @ApiOkResponse({ type: [AdminSupportThreadSummaryDto] })
  listAdminThreads(
    @Req() req: AuthenticatedRequest,
  ): Promise<AdminSupportThreadSummaryDto[]> {
    return this.paymentsService.listAdminThreads(req.user.id, req.user.role);
  }

  // route: GET /payments/admin/threads/:threadId -> SessionGuard + admin role -> load thread messages -> 200 SupportThreadDto
  @Get('admin/threads/:threadId')
  @UseGuards(SessionGuard, RolesGuard)
  @RequireAnyCapabilities('support.view_threads', 'support.reply')
  @ApiCookieAuth('session')
  @ApiOkResponse({ type: SupportThreadDto })
  getAdminThread(
    @Req() req: AuthenticatedRequest,
    @Param('threadId', ParseUUIDPipe) threadId: string,
  ): Promise<SupportThreadDto> {
    return this.paymentsService.getAdminThread(
      req.user.id,
      req.user.role,
      threadId,
    );
  }

  // route: POST /payments/admin/threads/:threadId/messages -> SessionGuard + admin role -> insert admin reply -> 204
  @Post('admin/threads/:threadId/messages')
  @UseGuards(SessionGuard, RolesGuard)
  @RequireCapabilities('support.reply')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth('session')
  replyToThread(
    @Req() req: AuthenticatedRequest,
    @Param('threadId', ParseUUIDPipe) threadId: string,
    @Body() dto: SendSupportMessageDto,
  ): Promise<void> {
    return this.paymentsService.replyToThread(
      req.user.id,
      req.user.role,
      threadId,
      dto.body,
    );
  }
}
