import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { CoursesModule } from '../courses/courses.module.js';
import { ExaminationsModule } from '../examinations/examinations.module.js';
import { LearningModule } from '../learning/learning.module.js';
import { UsersModule } from '../users/users.module.js';
import { AnalyticsController } from './analytics.controller.js';
import { AnalyticsService } from './analytics.service.js';
import { PlannerController } from './planner.controller.js';
import { PlannerService } from './planner.service.js';
import { ProgressController } from './progress.controller.js';
import { ProgressService } from './progress.service.js';

@Module({
  imports: [
    AuthModule,
    CoursesModule,
    LearningModule,
    ExaminationsModule,
    UsersModule,
  ],
  controllers: [ProgressController, PlannerController, AnalyticsController],
  providers: [ProgressService, PlannerService, AnalyticsService],
  exports: [ProgressService, PlannerService, AnalyticsService],
})
export class ProgressModule {}
