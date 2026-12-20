import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ContentModule } from '../content/content.module.js';
import { CoursesModule } from '../courses/courses.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { LearningController } from './learning.controller.js';
import { LearningService } from './learning.service.js';
import { PracticeAttemptController } from './practice-attempt.controller.js';
import { PracticeAttemptService } from './practice-attempt.service.js';
import { TimeSessionController } from './time-session.controller.js';
import { TimeSessionService } from './time-session.service.js';

@Module({
  imports: [AuthModule, ContentModule, CoursesModule, PaymentsModule],
  controllers: [
    LearningController,
    TimeSessionController,
    PracticeAttemptController,
  ],
  providers: [LearningService, TimeSessionService, PracticeAttemptService],
  exports: [LearningService, TimeSessionService, PracticeAttemptService],
})
export class LearningModule {}
