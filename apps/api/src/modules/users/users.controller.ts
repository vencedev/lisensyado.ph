import {
  Body,
  Controller,
  Get,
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
  CompleteOnboardingProfileDto,
  ProfileImageUploadRequestDto,
  ProfileImageUploadUrlDto,
  SetProfileImageDto,
  UpdatePresenceDto,
  UpdateUserProfileDto,
  UserPresenceDto,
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

  @Patch('me/onboarding-profile')
  @ApiOkResponse({ type: UserProfileDto })
  completeOnboardingProfile(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CompleteOnboardingProfileDto,
  ): Promise<UserProfileDto> {
    return this.usersService.completeOnboardingProfile(req.user.id, dto);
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

  @Get('me/presence')
  @ApiOkResponse({ type: UserPresenceDto })
  getPresence(@Req() req: AuthenticatedRequest): Promise<UserPresenceDto> {
    return this.usersService.getPresence(req.user.id);
  }

  @Post('me/presence')
  @ApiOkResponse({ type: UserPresenceDto })
  updatePresence(
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdatePresenceDto,
  ): Promise<UserPresenceDto> {
    return this.usersService.updatePresence(req.user.id, dto.mode);
  }
}
