import {
  Body,
  Controller,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/session.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import {
  ProfileImageUploadRequestDto,
  ProfileImageUploadUrlDto,
  SetProfileImageDto,
  UpdateUserProfileDto,
  UserProfileDto,
} from './users.dto.js';
import { UsersService } from './users.service.js';

@ApiTags('users')
@Controller('users')
@UseGuards(SessionGuard)
@ApiCookieAuth('session')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Patch('me/profile')
  @ApiOkResponse({ type: UserProfileDto })
  updateProfile(
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateUserProfileDto,
  ): Promise<UserProfileDto> {
    return this.usersService.updateProfile(req.user.id, dto);
  }

  @Post('me/avatar-upload-url')
  @ApiCreatedResponse({ type: ProfileImageUploadUrlDto })
  createAvatarUploadUrl(
    @Req() req: AuthenticatedRequest,
    @Body() dto: ProfileImageUploadRequestDto,
  ): Promise<ProfileImageUploadUrlDto> {
    return this.usersService.createProfileImageUploadUrl(
      req.user.id,
      dto.contentType,
      dto.size,
    );
  }

  @Patch('me/avatar')
  @ApiOkResponse({ type: UserProfileDto })
  setAvatar(
    @Req() req: AuthenticatedRequest,
    @Body() dto: SetProfileImageDto,
  ): Promise<UserProfileDto> {
    return this.usersService.setProfileImage(req.user.id, dto.objectKey);
  }
}
