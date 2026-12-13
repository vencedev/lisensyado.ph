import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ContentModule } from '../content/content.module.js';
import { CoursesModule } from '../courses/courses.module.js';
import { ExaminationsModule } from '../examinations/examinations.module.js';
import { ProgressModule } from '../progress/progress.module.js';
import { UsersModule } from '../users/users.module.js';
import { AdminController } from './admin.controller.js';

@Module({
  imports: [
    AuthModule,
    UsersModule,
    ProgressModule,
    ExaminationsModule,
    CoursesModule,
    ContentModule,
  ],
  controllers: [AdminController],
})
export class AdminModule {}
