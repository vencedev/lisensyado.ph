import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { CoursesModule } from '../courses/courses.module.js';
import { ExaminationsModule } from '../examinations/examinations.module.js';
import { LearningModule } from '../learning/learning.module.js';
import { UsersModule } from '../users/users.module.js';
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
  controllers: [ProgressController, PlannerController],
  providers: [ProgressService, PlannerService],
  exports: [ProgressService, PlannerService],
})
export class ProgressModule {}
