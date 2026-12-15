import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  RequireRoles,
  RolesGuard,
} from './roles.guard.js';
import { SessionGuard, type AuthenticatedRequest } from './session.guard.js';
import {
  CapabilityDto,
  CreateStaffRoleDto,
  SetStaffRoleAssignmentsDto,
  StaffRoleAuditDto,
  StaffRoleDto,
  StaffRoleUserDto,
  UpdateStaffRoleDto,
  UpdateStaffRoleLayoutDto,
} from './staff-roles.dto.js';
import { StaffRolesService } from './staff-roles.service.js';

@ApiTags('staff-roles')
@ApiCookieAuth('session')
@Controller('admin/staff-roles')
@UseGuards(SessionGuard, RolesGuard)
export class StaffRolesController {
  constructor(private readonly staffRolesService: StaffRolesService) {}

  @Get('capabilities')
  @RequireRoles('admin')
  @ApiOperation({ summary: 'List available Staff Role capabilities' })
  @ApiOkResponse({ type: [CapabilityDto] })
  listCapabilities() {
    return this.staffRolesService.listCapabilities();
  }

  @Get()
  @RequireRoles('admin')
  @ApiOperation({ summary: 'List Staff Roles' })
  @ApiOkResponse({ type: [StaffRoleDto] })
  listRoles() {
    return this.staffRolesService.listRoles();
  }

  @Post()
  @RequireRoles('admin')
  @ApiOperation({ summary: 'Create a Staff Role' })
  @ApiCreatedResponse({ type: StaffRoleDto })
  async createRole(
    @Req() req: AuthenticatedRequest,
    @Body() input: CreateStaffRoleDto,
  ) {
    return this.staffRolesService.createRole(req.user, input);
  }

  @Patch(':roleId')
  @RequireRoles('admin')
  @ApiOperation({ summary: 'Update Staff Role details or capabilities' })
  @ApiOkResponse({ type: StaffRoleDto })
  async updateRole(
    @Req() req: AuthenticatedRequest,
    @Param('roleId', ParseUUIDPipe) roleId: string,
    @Body() input: UpdateStaffRoleDto,
  ) {
    return this.staffRolesService.updateRole(req.user, roleId, input);
  }

  @Post(':roleId/activate')
  @RequireRoles('admin')
  @ApiOperation({ summary: 'Activate a Staff Role' })
  @ApiOkResponse({ type: StaffRoleDto })
  activateRole(
    @Req() req: AuthenticatedRequest,
    @Param('roleId', ParseUUIDPipe) roleId: string,
  ) {
    return this.staffRolesService.activateRole(req.user, roleId);
  }

  @Post(':roleId/retire')
  @RequireRoles('admin')
  @ApiOperation({ summary: 'Retire a Staff Role and remove its assignments' })
  @ApiOkResponse({ type: StaffRoleDto })
  retireRole(
    @Req() req: AuthenticatedRequest,
    @Param('roleId', ParseUUIDPipe) roleId: string,
  ) {
    return this.staffRolesService.retireRole(req.user, roleId);
  }

  @Put(':roleId/layout')
  @RequireRoles('admin')
  @ApiOperation({ summary: 'Set Staff Role portal navigation order' })
  @ApiOkResponse({ type: StaffRoleDto })
  updateLayout(
    @Req() req: AuthenticatedRequest,
    @Param('roleId', ParseUUIDPipe) roleId: string,
    @Body() input: UpdateStaffRoleLayoutDto,
  ) {
    return this.staffRolesService.updateRoleLayout(req.user, roleId, input);
  }

  @Get('users')
  @RequireRoles('admin')
  @ApiOperation({ summary: 'List Users and their assigned Staff Roles' })
  @ApiOkResponse({ type: [StaffRoleUserDto] })
  listUsers() {
    return this.staffRolesService.listUsers();
  }

  @Put('users/:userId')
  @RequireRoles('admin')
  @ApiOperation({ summary: 'Replace a User’s Staff Role assignments' })
  @ApiOkResponse({ type: StaffRoleUserDto })
  setUserRoles(
    @Req() req: AuthenticatedRequest,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() input: SetStaffRoleAssignmentsDto,
  ) {
    return this.staffRolesService.setUserRoles(req.user, userId, input);
  }

  @Get('audit')
  @RequireRoles('admin')
  @ApiOperation({
    summary: 'List recent Staff Role and assignment audit events',
  })
  @ApiOkResponse({ type: [StaffRoleAuditDto] })
  listAudit() {
    return this.staffRolesService.listAudit();
  }
}
