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
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  RequireCapabilities,
  RequireAnyCapabilities,
  RequireRoles,
  RolesGuard,
} from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import {
  AuthoringFlashcardDto,
  AuthoringLessonDto,
  AuthoringQuestionDto,
  CreateLessonMaterialDto,
  CreateLessonVideoDto,
  CreateFlashcardDto,
  CreateLessonDto,
  CreateQuestionDto,
  EmbeddedLessonDocumentImportDto,
  EmbeddedLessonDocumentPreviewDto,
  ImportEmbeddedLessonDocumentDto,
  LessonMaterialDto,
  LessonMaterialUploadRequestDto,
  LessonMaterialUploadUrlDto,
  ProgramAuthoringDto,
  UpdateLessonDto,
} from './content.dto.js';
import { ContentService } from './content.service.js';

@ApiTags('content')
@ApiCookieAuth('session')
@UseGuards(SessionGuard, RolesGuard)
@RequireRoles('admin')
@Controller('content')
export class ContentController {
  constructor(private readonly contentService: ContentService) {}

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

  // route: POST /content/lessons -> SessionGuard + RolesGuard -> create lesson -> 201 AuthoringLessonDto
  @Post('lessons')
  @RequireCapabilities('content.manage')
  @ApiCreatedResponse({ type: AuthoringLessonDto })
  createLesson(@Body() dto: CreateLessonDto): Promise<AuthoringLessonDto> {
    return this.contentService.createLesson(dto);
  }

  // route: PATCH /content/lessons/:lessonId -> SessionGuard + RolesGuard -> update lesson title, summary, and body -> 204
  @Patch('lessons/:lessonId')
  @RequireCapabilities('content.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  updateLesson(
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Body() dto: UpdateLessonDto,
  ): Promise<void> {
    return this.contentService.updateLesson(lessonId, dto);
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
  @ApiCreatedResponse({ type: EmbeddedLessonDocumentImportDto })
  importEmbeddedLessonDocument(
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Body() dto: ImportEmbeddedLessonDocumentDto,
  ): Promise<EmbeddedLessonDocumentImportDto> {
    return this.contentService.importEmbeddedLessonDocument(lessonId, dto);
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
