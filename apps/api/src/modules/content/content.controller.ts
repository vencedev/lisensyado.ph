import {
  ConflictException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/session.guard.js';
import {
  RequireCapabilities,
  RequireAnyCapabilities,
  RequireRoles,
  RolesGuard,
} from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import {
  AuthoringFlashcardDto,
  AuthoringQuestionDto,
  CreateLessonMaterialDto,
  CreateLessonVideoDto,
  CreateFlashcardDto,
  CreateLessonDraftDto,
  CreateQuestionDto,
  EmbeddedLessonDocumentPreviewDto,
  ImportEmbeddedLessonDocumentDto,
  LessonMaterialDto,
  LessonMaterialUploadRequestDto,
  LessonMaterialUploadUrlDto,
  LessonDraftDto,
  LessonEditorLockDto,
  LessonAssetUploadRequestDto,
  LessonAssetUploadUrlDto,
  PublishLessonDraftDto,
  ProgramAuthoringDto,
  ReorderTopicLessonsDto,
  SaveLessonDraftDto,
  AssessmentItemLockDto,
  UpdateLessonDto,
} from './content.dto.js';
import { ContentService } from './content.service.js';
import { LessonDraftsService } from './lesson-drafts.service.js';

@ApiTags('content')
@ApiCookieAuth('session')
@UseGuards(SessionGuard, RolesGuard)
@RequireRoles('admin')
@Controller('content')
export class ContentController {
  constructor(
    private readonly contentService: ContentService,
    private readonly lessonDraftsService: LessonDraftsService,
  ) {}

  // route: GET /content/programs/:programId/authoring -> SessionGuard + RolesGuard -> ProgramAuthoringDto
  @Get('programs/:programId/authoring')
  @RequireAnyCapabilities(
    'content.view',
    'content.manage',
    'courses.manage_topics',
    'courses.manage_programs',
  )
  @ApiOkResponse({ type: ProgramAuthoringDto })
  getProgramAuthoring(
    @Param('programId') programId: string,
  ): Promise<ProgramAuthoringDto> {
    return this.contentService.getProgramAuthoring(programId);
  }

  @Patch('subjects/:subjectId/lessons/order')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireCapabilities('content.manage')
  @ApiNoContentResponse()
  reorderTopicLessons(
    @Req() req: AuthenticatedRequest,
    @Param('subjectId', ParseUUIDPipe) subjectId: string,
    @Body() dto: ReorderTopicLessonsDto,
  ): Promise<void> {
    return this.contentService.reorderTopicLessons(
      subjectId,
      dto.lessonIds,
      req.user.id,
    );
  }

  // route: POST /content/lessons -> SessionGuard + RolesGuard -> create lesson draft
  @Post('lessons')
  @RequireCapabilities('content.manage')
  @ApiCreatedResponse({ type: LessonDraftDto })
  createLesson(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateLessonDraftDto,
  ): Promise<LessonDraftDto> {
    return this.lessonDraftsService.createDraft(dto, req.user.id);
  }

  @Post('lessons/drafts')
  @RequireCapabilities('content.manage')
  @ApiCreatedResponse({ type: LessonDraftDto })
  createLessonDraft(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateLessonDraftDto,
  ): Promise<LessonDraftDto> {
    return this.lessonDraftsService.createDraft(dto, req.user.id);
  }

  @Post('lessons/:lessonId/editor-lock')
  @RequireCapabilities('content.manage')
  @ApiOkResponse({ type: LessonEditorLockDto })
  acquireLessonEditorLock(
    @Req() req: AuthenticatedRequest,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
  ): Promise<LessonEditorLockDto> {
    return this.lessonDraftsService.acquireLessonLock(lessonId, req.user.id);
  }

  @Patch('lessons/:lessonId/editor-lock')
  @RequireCapabilities('content.manage')
  @ApiOkResponse({ type: LessonEditorLockDto })
  renewLessonEditorLock(
    @Req() req: AuthenticatedRequest,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
  ): Promise<LessonEditorLockDto> {
    return this.lessonDraftsService.renewLessonLock(lessonId, req.user.id);
  }

  @Delete('lessons/:lessonId/editor-lock')
  @RequireCapabilities('content.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  releaseLessonEditorLock(
    @Req() req: AuthenticatedRequest,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
  ): Promise<void> {
    return this.lessonDraftsService.releaseLessonLock(lessonId, req.user.id);
  }

  @Get('lessons/:lessonId/draft')
  @RequireCapabilities('content.manage')
  @ApiOkResponse({ type: LessonDraftDto })
  getLessonDraft(
    @Req() req: AuthenticatedRequest,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
  ): Promise<LessonDraftDto> {
    return this.lessonDraftsService.getDraft(lessonId, req.user.id);
  }

  @Put('lessons/:lessonId/draft')
  @RequireCapabilities('content.manage')
  @ApiOkResponse({ type: LessonDraftDto })
  saveLessonDraft(
    @Req() req: AuthenticatedRequest,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Body() dto: SaveLessonDraftDto,
  ): Promise<LessonDraftDto> {
    return this.lessonDraftsService.saveDraft(lessonId, req.user.id, dto);
  }

  @Post('lessons/:lessonId/draft/publish')
  @RequireCapabilities('content.manage')
  @ApiOkResponse({ type: Object })
  publishLessonDraft(
    @Req() req: AuthenticatedRequest,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Body() dto: PublishLessonDraftDto,
  ) {
    if (!dto.confirmSharedUpdates) {
      throw new ConflictException(
        'Confirm the shared assessment impact before publishing.',
      );
    }
    return this.lessonDraftsService.publishDraft(
      lessonId,
      req.user.id,
      dto.version,
    );
  }

  @Post('assessment-locks')
  @RequireCapabilities('content.manage')
  @ApiOkResponse({ type: LessonEditorLockDto })
  acquireAssessmentLock(
    @Req() req: AuthenticatedRequest,
    @Body() dto: AssessmentItemLockDto,
  ): Promise<LessonEditorLockDto> {
    return this.lessonDraftsService.acquireAssessmentLock(
      dto.itemType,
      dto.itemId,
      req.user.id,
    );
  }

  @Delete('assessment-locks')
  @RequireCapabilities('content.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  releaseAssessmentLock(
    @Req() req: AuthenticatedRequest,
    @Body() dto: AssessmentItemLockDto,
  ): Promise<void> {
    return this.lessonDraftsService.releaseAssessmentLock(
      dto.itemType,
      dto.itemId,
      req.user.id,
    );
  }

  @Post('lessons/:lessonId/assets/upload-url')
  @RequireCapabilities('content.manage')
  @ApiCreatedResponse({ type: LessonAssetUploadUrlDto })
  createLessonAssetUploadUrl(
    @Req() req: AuthenticatedRequest,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Body() dto: LessonAssetUploadRequestDto,
  ): Promise<LessonAssetUploadUrlDto> {
    return this.lessonDraftsService.createAssetUploadUrl(
      lessonId,
      req.user.id,
      dto,
    );
  }

  @Get('lessons/:lessonId/assets/:assetId/preview')
  @RequireCapabilities('content.manage')
  async previewLessonAsset(
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Param('assetId', ParseUUIDPipe) assetId: string,
    @Headers('range') range: string | undefined,
    @Res() response: Response,
  ): Promise<void> {
    const asset = await this.contentService.streamLessonAsset(
      lessonId,
      assetId,
      range,
      true,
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

  // route: PATCH /content/lessons/:lessonId -> stage metadata changes in the lesson draft
  @Patch('lessons/:lessonId')
  @RequireCapabilities('content.manage')
  @ApiOkResponse({ type: LessonDraftDto })
  updateLesson(
    @Req() req: AuthenticatedRequest,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Body() dto: UpdateLessonDto,
  ): Promise<LessonDraftDto> {
    return this.lessonDraftsService.stageLessonUpdate(
      lessonId,
      req.user.id,
      dto,
    );
  }

  @Get('lessons/:lessonId/embedded-document')
  @RequireAnyCapabilities('content.view', 'content.manage')
  @ApiOkResponse({ type: Object })
  getEmbeddedLessonDocument(
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
  ): Promise<Record<string, unknown>> {
    return this.contentService.getEmbeddedLessonDocument(lessonId);
  }

  @Post('lessons/:lessonId/embedded-document/preview')
  @RequireCapabilities('content.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: EmbeddedLessonDocumentPreviewDto })
  previewEmbeddedLessonDocument(
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Body() dto: ImportEmbeddedLessonDocumentDto,
  ): Promise<EmbeddedLessonDocumentPreviewDto> {
    return this.contentService.previewEmbeddedLessonDocument(lessonId, dto);
  }

  @Post('lessons/:lessonId/embedded-document')
  @RequireCapabilities('content.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: LessonDraftDto })
  importEmbeddedLessonDocument(
    @Req() req: AuthenticatedRequest,
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Body() dto: ImportEmbeddedLessonDocumentDto,
  ): Promise<LessonDraftDto> {
    return this.lessonDraftsService.stageEmbeddedDocument(
      lessonId,
      req.user.id,
      dto.document,
    );
  }

  @Post('lessons/:lessonId/material-upload-url')
  @RequireCapabilities('content.manage')
  @ApiCreatedResponse({ type: LessonMaterialUploadUrlDto })
  createLessonMaterialUploadUrl(
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Body() dto: LessonMaterialUploadRequestDto,
  ): Promise<LessonMaterialUploadUrlDto> {
    return this.contentService.createLessonMaterialUploadUrl(lessonId, dto);
  }

  @Post('lessons/:lessonId/materials')
  @RequireCapabilities('content.manage')
  @ApiCreatedResponse({ type: LessonMaterialDto })
  addLessonMaterial(
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Body() dto: CreateLessonMaterialDto,
  ): Promise<LessonMaterialDto> {
    return this.contentService.addLessonMaterial(lessonId, dto);
  }

  @Post('lessons/:lessonId/video-links')
  @RequireCapabilities('content.manage')
  @ApiCreatedResponse({ type: LessonMaterialDto })
  addLessonVideoLink(
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Body() dto: CreateLessonVideoDto,
  ): Promise<LessonMaterialDto> {
    return this.contentService.addLessonVideoLink(lessonId, dto);
  }

  @Delete('materials/:materialId')
  @RequireCapabilities('content.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteLessonMaterial(
    @Param('materialId', ParseUUIDPipe) materialId: string,
  ): Promise<void> {
    return this.contentService.deleteLessonMaterial(materialId);
  }

  // route: DELETE /content/lessons/:lessonId -> SessionGuard + RolesGuard -> delete lesson -> 204
  @Delete('lessons/:lessonId')
  @RequireCapabilities('content.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteLesson(@Param('lessonId') lessonId: string): Promise<void> {
    return this.contentService.deleteLesson(lessonId);
  }

  // route: POST /content/questions -> SessionGuard + RolesGuard -> create question -> 201 AuthoringQuestionDto
  @Post('questions')
  @RequireCapabilities('content.manage')
  @ApiCreatedResponse({ type: AuthoringQuestionDto })
  createQuestion(
    @Body() dto: CreateQuestionDto,
  ): Promise<AuthoringQuestionDto> {
    return this.contentService.createQuestion(dto);
  }

  // route: DELETE /content/questions/:questionId -> SessionGuard + RolesGuard -> delete question -> 204
  @Delete('questions/:questionId')
  @RequireCapabilities('content.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteQuestion(@Param('questionId') questionId: string): Promise<void> {
    return this.contentService.deleteQuestion(questionId);
  }

  // route: POST /content/flashcards -> SessionGuard + RolesGuard -> create flashcard -> 201 AuthoringFlashcardDto
  @Post('flashcards')
  @RequireCapabilities('content.manage')
  @ApiCreatedResponse({ type: AuthoringFlashcardDto })
  createFlashcard(
    @Body() dto: CreateFlashcardDto,
  ): Promise<AuthoringFlashcardDto> {
    return this.contentService.createFlashcard(dto);
  }

  // route: DELETE /content/flashcards/:flashcardId -> SessionGuard + RolesGuard -> delete flashcard -> 204
  @Delete('flashcards/:flashcardId')
  @RequireCapabilities('content.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteFlashcard(@Param('flashcardId') flashcardId: string): Promise<void> {
    return this.contentService.deleteFlashcard(flashcardId);
  }

}
