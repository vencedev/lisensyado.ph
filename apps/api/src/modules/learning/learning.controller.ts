import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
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
  ActivateLessonFlashcardsDto,
  CheckPracticeDto,
  CreateLessonAnnotationDto,
  FlashcardReviewResultDto,
  LearningNotificationsDto,
  LearningOverviewDto,
  LearningTrailEntryDto,
  LessonDocumentSearchResultDto,
  LessonFlashcardDto,
  LessonInlineQuestionDto,
  PracticeResultDto,
  LessonPracticeSetDto,
  LessonPracticeSubmitResultDto,
  SubmitLessonPracticeDto,
  QuestionSolutionDto,
  ReviewFlashcardDto,
  StreakDto,
} from './learning.dto.js';
import { LearningService } from './learning.service.js';

@ApiTags('learning')
@ApiCookieAuth('session')
@UseGuards(SessionGuard)
@Controller('learning')
export class LearningController {
  constructor(private readonly learningService: LearningService) {}

  // route: GET /learning/programs/:programId/overview -> SessionGuard -> Content + completions/reviews -> 200 LearningOverviewDto
  @Get('programs/:programId/overview')
  @ApiOkResponse({ type: LearningOverviewDto })
  getOverview(
    @Req() req: AuthenticatedRequest,
    @Param('programId', ParseUUIDPipe) programId: string,
  ): Promise<LearningOverviewDto> {
    return this.learningService.getProgramOverview(req.user.id, programId);
  }

  @Get('lessons/:lessonId/document')
  @ApiOkResponse({ type: Object })
  getLessonDocument(
    @Req() req: AuthenticatedRequest,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
  ) {
    return this.learningService.getLessonDocument(req.user.id, lessonId);
  }

  @Get('lessons/:lessonId/assets/:assetId')
  async streamLessonAsset(
    @Req() req: AuthenticatedRequest,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Param('assetId', ParseUUIDPipe) assetId: string,
    @Headers('range') rangeHeader: string | undefined,
    @Res() response: Response,
  ): Promise<void> {
    const asset = await this.learningService.streamLessonAsset(
      req.user.id,
      lessonId,
      assetId,
      rangeHeader,
    );
    response.status(asset.statusCode).set({
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, no-store',
      'Content-Length': String(asset.contentLength),
      'Content-Type': asset.contentType,
      'X-Content-Type-Options': 'nosniff',
      ...(asset.contentRange ? { 'Content-Range': asset.contentRange } : {}),
    });
    asset.body.pipe(response);
  }

  @Get('lessons/:lessonId/inline-questions')
  @ApiOkResponse({ type: [LessonInlineQuestionDto] })
  getLessonInlineQuestions(
    @Req() req: AuthenticatedRequest,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
  ): Promise<LessonInlineQuestionDto[]> {
    return this.learningService.getLessonInlineQuestions(req.user.id, lessonId);
  }

  @Get('lessons/:lessonId/annotations')
  @ApiOkResponse({ type: [Object] })
  listAnnotations(
    @Req() req: AuthenticatedRequest,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
  ) {
    return this.learningService.listAnnotations(req.user.id, lessonId);
  }

  @Post('lessons/:lessonId/annotations')
  @ApiCreatedResponse({ type: Object })
  createAnnotation(
    @Req() req: AuthenticatedRequest,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Body() dto: CreateLessonAnnotationDto,
  ) {
    return this.learningService.createAnnotation(req.user.id, lessonId, dto);
  }

  @Delete('annotations/:annotationId')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteAnnotation(
    @Req() req: AuthenticatedRequest,
    @Param('annotationId', ParseUUIDPipe) annotationId: string,
  ): Promise<void> {
    return this.learningService.deleteAnnotation(req.user.id, annotationId);
  }

  @Get('programs/:programId/search')
  @ApiOkResponse({ type: [LessonDocumentSearchResultDto] })
  searchProgramDocuments(
    @Req() req: AuthenticatedRequest,
    @Param('programId', ParseUUIDPipe) programId: string,
    @Query('q') query: string,
  ): Promise<LessonDocumentSearchResultDto[]> {
    return this.learningService.searchProgramDocuments(
      req.user.id,
      programId,
      query ?? '',
    );
  }

  // route: GET /learning/lessons/:lessonId/flashcards -> SessionGuard -> LessonFlashcardDto[]
  @Get('lessons/:lessonId/flashcards')
  @ApiOkResponse({ type: [LessonFlashcardDto] })
  getLessonFlashcards(
    @Req() req: AuthenticatedRequest,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
  ): Promise<LessonFlashcardDto[]> {
    return this.learningService.getLessonFlashcards(req.user.id, lessonId);
  }

  // route: POST /learning/lessons/:lessonId/flashcards/activate -> SessionGuard -> LessonFlashcardDto[]
  @Post('lessons/:lessonId/flashcards/activate')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: [LessonFlashcardDto] })
  activateLessonFlashcards(
    @Req() req: AuthenticatedRequest,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Body() dto: ActivateLessonFlashcardsDto,
  ): Promise<LessonFlashcardDto[]> {
    return this.learningService.activateLessonFlashcards(
      req.user.id,
      lessonId,
      dto.flashcardIds,
    );
  }

  // route: POST /learning/lessons/:lessonId/visit -> SessionGuard -> record trail -> 200 LearningTrailEntryDto
  @Post('lessons/:lessonId/visit')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: LearningTrailEntryDto })
  recordLessonVisit(
    @Req() req: AuthenticatedRequest,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
  ): Promise<LearningTrailEntryDto> {
    return this.learningService.recordLessonVisit(req.user.id, lessonId);
  }

  // route: GET /learning/notifications -> SessionGuard -> LearningNotificationsDto
  @Get('notifications')
  @ApiOkResponse({ type: LearningNotificationsDto })
  listNotifications(
    @Req() req: AuthenticatedRequest,
  ): Promise<LearningNotificationsDto> {
    return this.learningService.listNotifications(req.user.id);
  }

  // route: POST /learning/notifications/read-all -> SessionGuard -> 204
  @Post('notifications/read-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  markAllNotificationsRead(
    @Req() req: AuthenticatedRequest,
  ): Promise<void> {
    return this.learningService.markAllNotificationsRead(req.user.id);
  }

  // route: POST /learning/lessons/:lessonId/complete -> SessionGuard -> idempotent completion insert -> 204
  @Post('lessons/:lessonId/complete')
  @HttpCode(HttpStatus.NO_CONTENT)
  completeLesson(
    @Req() req: AuthenticatedRequest,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
  ): Promise<void> {
    return this.learningService.completeLesson(req.user.id, lessonId);
  }

  // route: GET /learning/lessons/:lessonId/practice -> SessionGuard -> LessonPracticeSetDto
  @Get('lessons/:lessonId/practice')
  @ApiOkResponse({ type: LessonPracticeSetDto })
  getLessonPractice(
    @Req() req: AuthenticatedRequest,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
  ): Promise<LessonPracticeSetDto> {
    return this.learningService.getLessonPracticeSet(req.user.id, lessonId);
  }

  // route: POST /learning/lessons/:lessonId/practice/submit -> SessionGuard -> LessonPracticeSubmitResultDto
  @Post('lessons/:lessonId/practice/submit')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: LessonPracticeSubmitResultDto })
  submitLessonPractice(
    @Req() req: AuthenticatedRequest,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Body() dto: SubmitLessonPracticeDto,
  ): Promise<LessonPracticeSubmitResultDto> {
    return this.learningService.submitLessonPractice(
      req.user.id,
      lessonId,
      dto,
    );
  }

  // route: POST /learning/practice/check -> SessionGuard -> grade MCQ/numerical -> 200 PracticeResultDto
  @Post('practice/check')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: PracticeResultDto })
  checkPractice(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CheckPracticeDto,
  ): Promise<PracticeResultDto> {
    return this.learningService.checkPracticeAnswer(
      req.user.id,
      dto.questionId,
      dto.answer,
    );
  }

  // route: GET /learning/questions/:questionId/solution -> SessionGuard -> QuestionSolutionDto
  @Get('questions/:questionId/solution')
  @ApiOkResponse({ type: QuestionSolutionDto })
  getQuestionSolution(
    @Req() req: AuthenticatedRequest,
    @Param('questionId', ParseUUIDPipe) questionId: string,
  ): Promise<QuestionSolutionDto> {
    return this.learningService.getQuestionSolution(req.user.id, questionId);
  }

  // route: POST /learning/flashcards/:flashcardId/review -> SessionGuard -> upsert spaced-repetition review -> 200 FlashcardReviewResultDto
  @Post('flashcards/:flashcardId/review')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: FlashcardReviewResultDto })
  reviewFlashcard(
    @Req() req: AuthenticatedRequest,
    @Param('flashcardId', ParseUUIDPipe) flashcardId: string,
    @Body() dto: ReviewFlashcardDto,
  ): Promise<FlashcardReviewResultDto> {
    return this.learningService.reviewFlashcard(
      req.user.id,
      flashcardId,
      dto.rating,
    );
  }

  // route: GET /learning/streak -> SessionGuard -> compute consecutive check-in streak -> 200 StreakDto
  @Get('streak')
  @ApiOkResponse({ type: StreakDto })
  getStreak(@Req() req: AuthenticatedRequest): Promise<StreakDto> {
    return this.learningService.getStreak(req.user.id);
  }

  // route: POST /learning/streak/check-in -> SessionGuard -> idempotent today check-in -> 200 StreakDto
  @Post('streak/check-in')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: StreakDto })
  checkInToday(@Req() req: AuthenticatedRequest): Promise<StreakDto> {
    return this.learningService.checkInToday(req.user.id);
  }
}
