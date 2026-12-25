import { Module } from '@nestjs/common';
import { StorageService } from '../../common/storage.service.js';
import { AuthModule } from '../auth/auth.module.js';
import { ContentController } from './content.controller.js';
import { ContentService } from './content.service.js';
import { LessonDraftsService } from './lesson-drafts.service.js';

@Module({
  imports: [AuthModule],
  controllers: [ContentController],
  providers: [ContentService, LessonDraftsService, StorageService],
  exports: [ContentService, LessonDraftsService],
})
export class ContentModule {}
