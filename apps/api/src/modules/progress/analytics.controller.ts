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
  ApiOkResponse,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import {
  type AuthenticatedRequest,
  SessionGuard,
} from '../auth/session.guard.js';
import {
  AnalyticsOverviewDto,
  AnalyticsTrendPointDto,
  ReadinessEstimateDto,
  RecommendationDto,
  RecommendationFeedbackDto,
  SubjectAnalyticsDto,
} from './analytics.dto.js';
import { AnalyticsService } from './analytics.service.js';

@ApiTags('progress')
@ApiCookieAuth('session')
@UseGuards(SessionGuard)
@Controller('progress')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('analytics/overview')
  @ApiQuery({ name: 'programId', required: true, type: String })
  @ApiOkResponse({ type: AnalyticsOverviewDto })
  getOverview(
    @Req() req: AuthenticatedRequest,
    @Query('programId', ParseUUIDPipe) programId: string,
  ): Promise<AnalyticsOverviewDto> {
    return this.analyticsService.getOverview(req.user.id, programId);
  }

  @Get('analytics/subjects')
  @ApiQuery({ name: 'programId', required: true, type: String })
  @ApiOkResponse({ type: [SubjectAnalyticsDto] })
  getSubjects(
    @Req() req: AuthenticatedRequest,
    @Query('programId', ParseUUIDPipe) programId: string,
  ): Promise<SubjectAnalyticsDto[]> {
    return this.analyticsService.getSubjects(req.user.id, programId);
  }

  @Get('analytics/trends')
  @ApiQuery({ name: 'programId', required: true, type: String })
  @ApiQuery({ name: 'days', required: false, type: Number })
  @ApiOkResponse({ type: [AnalyticsTrendPointDto] })
  getTrends(
    @Req() req: AuthenticatedRequest,
    @Query('programId', ParseUUIDPipe) programId: string,
    @Query('days') days?: string,
  ): Promise<AnalyticsTrendPointDto[]> {
    return this.analyticsService.getTrends(
      req.user.id,
      programId,
      days ? Number(days) : undefined,
    );
  }

  @Get('readiness')
  @ApiQuery({ name: 'programId', required: true, type: String })
  @ApiOkResponse({ type: ReadinessEstimateDto })
  getReadiness(
    @Req() req: AuthenticatedRequest,
    @Query('programId', ParseUUIDPipe) programId: string,
  ): Promise<ReadinessEstimateDto> {
    return this.analyticsService.getReadiness(req.user.id, programId);
  }

  @Get('recommendations')
  @ApiQuery({ name: 'programId', required: true, type: String })
  @ApiOkResponse({ type: [RecommendationDto] })
  getRecommendations(
    @Req() req: AuthenticatedRequest,
    @Query('programId', ParseUUIDPipe) programId: string,
  ): Promise<RecommendationDto[]> {
    return this.analyticsService.getRecommendations(req.user.id, programId);
  }

  @Post('recommendations/:id/dismiss')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: RecommendationDto })
  dismissRecommendation(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RecommendationDto> {
    return this.analyticsService.dismissRecommendation(req.user.id, id);
  }

  @Post('recommendations/:id/complete')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: RecommendationDto })
  completeRecommendation(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RecommendationDto> {
    return this.analyticsService.completeRecommendation(req.user.id, id);
  }

  @Post('recommendations/:id/feedback')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: RecommendationDto })
  submitFeedback(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RecommendationFeedbackDto,
  ): Promise<RecommendationDto> {
    return this.analyticsService.submitFeedback(
      req.user.id,
      id,
      dto.feedback,
      dto.note,
    );
  }
}
