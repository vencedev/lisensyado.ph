import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { AuthUserDto } from '../auth/auth.dto.js';
import { RequireRoles, RolesGuard } from '../auth/roles.guard.js';
import {
  type AuthenticatedRequest,
  SessionGuard,
} from '../auth/session.guard.js';
import { UsersService } from '../users/users.service.js';
import { UpdateUserRoleDto } from './admin.dto.js';

@ApiTags('admin')
@ApiCookieAuth('session')
@UseGuards(SessionGuard, RolesGuard)
@RequireRoles('admin')
@Controller('admin')
export class AdminController {
  constructor(private readonly usersService: UsersService) {}

  // route: GET /admin/users -> SessionGuard + RolesGuard('admin') -> UsersService.listUsers -> 200 AuthUserDto[]
  @Get('users')
  @ApiOkResponse({ type: [AuthUserDto] })
  listUsers(): Promise<AuthUserDto[]> {
    return this.usersService.listUsers();
  }

  // route: PATCH /admin/users/:userId/role -> SessionGuard + RolesGuard('admin') -> prevent self-demotion -> UsersService.updateRole -> 200 AuthUserDto
  @Patch('users/:userId/role')
  @ApiOkResponse({ type: AuthUserDto })
  async updateUserRole(
    @Req() req: AuthenticatedRequest,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: UpdateUserRoleDto,
  ): Promise<AuthUserDto> {
    if (req.user.id === userId && dto.role !== 'admin') {
      throw new BadRequestException('Cannot remove your own admin role');
    }
    const updated = await this.usersService.updateRole(userId, dto.role);
    if (!updated) {
      throw new NotFoundException('User not found');
    }
    return updated;
  }
}
