import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { DbModule } from './db/db.module.js';
import { RedisModule } from './infra/redis/redis.module.js';
import { AdminModule } from './modules/admin/admin.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { ChatModule } from './modules/chat/chat.module.js';
import { ContentModule } from './modules/content/content.module.js';
import { CoursesModule } from './modules/courses/courses.module.js';
import { ExaminationsModule } from './modules/examinations/examinations.module.js';
import { LearningModule } from './modules/learning/learning.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { PaymentsModule } from './modules/payments/payments.module.js';
import { ProgressModule } from './modules/progress/progress.module.js';
import { UsersModule } from './modules/users/users.module.js';

@Module({
  imports: [
    DbModule,
    RedisModule,
    UsersModule,
    AuthModule,
    AdminModule,
    CoursesModule,
    ContentModule,
    PaymentsModule,
    LearningModule,
    ExaminationsModule,
    ProgressModule,
    NotificationsModule,
    ChatModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
