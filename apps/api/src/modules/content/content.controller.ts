import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { RequireRoles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import {
  AuthoringFlashcardDto,
  AuthoringLessonDto,
  AuthoringQuestionDto,
  CreateFlashcardDto,
  CreateLessonDto,
  CreateQuestionDto,
  ProgramAuthoringDto,
} from './content.dto.js';
import { ContentService } from './content.service.js';

@ApiTags('content')
@ApiCookieAuth('session')
@UseGuards(SessionGuard, RolesGuard)
@RequireRoles('instructor', 'admin')
@Controller('content')
export class ContentController {
  constructor(private readonly contentService: ContentService) {}

  // route: GET /content/programs/:programId/authoring -> SessionGuard + RolesGuard -> ProgramAuthoringDto
  @Get('programs/:programId/authoring')
  @ApiOkResponse({ type: ProgramAuthoringDto })
  getProgramAuthoring(
    @Param('programId') programId: string,
  ): Promise<ProgramAuthoringDto> {
    return this.contentService.getProgramAuthoring(programId);
  }

  // route: POST /content/lessons -> SessionGuard + RolesGuard -> create lesson -> 201 AuthoringLessonDto
  @Post('lessons')
  @ApiCreatedResponse({ type: AuthoringLessonDto })
  createLesson(@Body() dto: CreateLessonDto): Promise<AuthoringLessonDto> {
    return this.contentService.createLesson(dto);
  }

  // route: DELETE /content/lessons/:lessonId -> SessionGuard + RolesGuard -> delete lesson -> 204
  @Delete('lessons/:lessonId')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteLesson(@Param('lessonId') lessonId: string): Promise<void> {
    return this.contentService.deleteLesson(lessonId);
  }

  // route: POST /content/questions -> SessionGuard + RolesGuard -> create question -> 201 AuthoringQuestionDto
  @Post('questions')
  @ApiCreatedResponse({ type: AuthoringQuestionDto })
  createQuestion(
    @Body() dto: CreateQuestionDto,
  ): Promise<AuthoringQuestionDto> {
    return this.contentService.createQuestion(dto);
  }

  // route: DELETE /content/questions/:questionId -> SessionGuard + RolesGuard -> delete question -> 204
  @Delete('questions/:questionId')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteQuestion(@Param('questionId') questionId: string): Promise<void> {
    return this.contentService.deleteQuestion(questionId);
  }

  // route: POST /content/flashcards -> SessionGuard + RolesGuard -> create flashcard -> 201 AuthoringFlashcardDto
  @Post('flashcards')
  @ApiCreatedResponse({ type: AuthoringFlashcardDto })
  createFlashcard(
    @Body() dto: CreateFlashcardDto,
  ): Promise<AuthoringFlashcardDto> {
    return this.contentService.createFlashcard(dto);
  }

  // route: DELETE /content/flashcards/:flashcardId -> SessionGuard + RolesGuard -> delete flashcard -> 204
  @Delete('flashcards/:flashcardId')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteFlashcard(@Param('flashcardId') flashcardId: string): Promise<void> {
    return this.contentService.deleteFlashcard(flashcardId);
  }
}
