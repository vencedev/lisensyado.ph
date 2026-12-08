import { Module } from '@nestjs/common';
import { StorageService } from '../../common/storage.service.js';
import { AuthModule } from '../auth/auth.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';

@Module({
  imports: [AuthModule, NotificationsModule],
  controllers: [PaymentsController],
  providers: [PaymentsService, StorageService],
  exports: [PaymentsService],
})
export class PaymentsModule {}
