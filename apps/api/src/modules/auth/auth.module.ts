import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { UsersModule } from '../users/users.module.js';
import { UsersController } from '../users/users.controller.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { AuthorizationService } from './authorization.service.js';
import { RolesGuard } from './roles.guard.js';
import { SessionGuard } from './session.guard.js';
import { StaffRolesController } from './staff-roles.controller.js';
import { StaffRolesService } from './staff-roles.service.js';

@Module({
  imports: [UsersModule, NotificationsModule],
  // Keep the profile controller here to reuse the auth-owned session guard without a module cycle.
  controllers: [AuthController, StaffRolesController, UsersController],
  providers: [
    AuthService,
    AuthorizationService,
    StaffRolesService,
    SessionGuard,
    RolesGuard,
  ],
  exports: [AuthService, AuthorizationService, SessionGuard, RolesGuard],
})
export class AuthModule {}
