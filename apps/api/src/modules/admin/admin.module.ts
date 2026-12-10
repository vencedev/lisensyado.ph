import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ExaminationsModule } from '../examinations/examinations.module.js';
import { ProgressModule } from '../progress/progress.module.js';
import { UsersModule } from '../users/users.module.js';
import { AdminController } from './admin.controller.js';

@Module({
  imports: [AuthModule, UsersModule, ProgressModule, ExaminationsModule],
  controllers: [AdminController],
})
export class AdminModule {}
