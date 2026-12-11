import { Module } from '@nestjs/common';
import { StorageService } from '../../common/storage.service.js';
import { AuthModule } from '../auth/auth.module.js';
import { ContentController } from './content.controller.js';
import { ContentService } from './content.service.js';

@Module({
  imports: [AuthModule],
  controllers: [ContentController],
  providers: [ContentService, StorageService],
  exports: [ContentService],
})
export class ContentModule {}
