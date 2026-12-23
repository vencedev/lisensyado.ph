import { Module } from '@nestjs/common';
import { StorageService } from '../../common/storage.service.js';
import { AuthModule } from '../auth/auth.module.js';
import { ChatController } from './chat.controller.js';
import { ChatService } from './chat.service.js';

@Module({
  imports: [AuthModule],
  controllers: [ChatController],
  providers: [ChatService, StorageService],
  exports: [ChatService],
})
export class ChatModule {}
