import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ContentModule } from '../content/content.module.js';
import { CoursesModule } from '../courses/courses.module.js';
import { ExaminationsModule } from '../examinations/examinations.module.js';
import { LearningModule } from '../learning/learning.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { ProgressModule } from '../progress/progress.module.js';
import { UsersModule } from '../users/users.module.js';
import { AdminReportService } from './admin-report.service.js';
import { AdminController } from './admin.controller.js';
import { AdminPaymentsController } from './admin-payments.controller.js';

@Module({
  imports: [
    AuthModule,
    UsersModule,
    ProgressModule,
    ExaminationsModule,
    CoursesModule,
    ContentModule,
    LearningModule,
    PaymentsModule,
  ],
  controllers: [AdminController, AdminPaymentsController],
  providers: [AdminReportService],
})
export class AdminModule {}
