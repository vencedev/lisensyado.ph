import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import {
  type AuthenticatedRequest,
  SessionGuard,
} from '../auth/session.guard.js';
import {
  ChatImageUploadRequestDto,
  ChatImageUploadUrlDto,
  ChatMessageDto,
  ChatRoomDto,
  ChatUnreadSummaryDto,
  ChatUserSummaryDto,
  CreateDmRoomDto,
  CreateGroupRoomDto,
  RespondChatRequestDto,
  SendChatMessageDto,
} from './chat.dto.js';
import { ChatService } from './chat.service.js';

@ApiTags('chat')
@ApiCookieAuth('session')
@UseGuards(SessionGuard)
@Controller('chat')
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Get('rooms')
  @ApiOkResponse({ type: [ChatRoomDto] })
  listRooms(@Req() req: AuthenticatedRequest): Promise<ChatRoomDto[]> {
    return this.chatService.listRooms(req.user.id);
  }

  @Get('unread-count')
  @ApiOkResponse({ type: ChatUnreadSummaryDto })
  getUnreadSummary(
    @Req() req: AuthenticatedRequest,
  ): Promise<ChatUnreadSummaryDto> {
    return this.chatService.getUnreadSummary(req.user.id);
  }

  @Get('users')
  @ApiQuery({ name: 'q', required: false })
  @ApiOkResponse({ type: [ChatUserSummaryDto] })
  searchUsers(
    @Req() req: AuthenticatedRequest,
    @Query('q') q?: string,
  ): Promise<ChatUserSummaryDto[]> {
    return this.chatService.searchUsers(req.user.id, q);
  }

  @Post('dm')
  @ApiCreatedResponse({ type: ChatRoomDto })
  openDm(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateDmRoomDto,
  ): Promise<ChatRoomDto> {
    return this.chatService.getOrCreateDmRoom(req.user.id, dto.targetUserId);
  }

  @Post('groups')
  @ApiCreatedResponse({ type: ChatRoomDto })
  createGroup(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateGroupRoomDto,
  ): Promise<ChatRoomDto> {
    return this.chatService.createGroupRoom(
      req.user.id,
      dto.name,
      dto.memberUserIds,
    );
  }

  @Post('rooms/:roomId/request-decision')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  respondToRequest(
    @Req() req: AuthenticatedRequest,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Body() dto: RespondChatRequestDto,
  ): Promise<void> {
    return this.chatService.respondToRequest(
      roomId,
      req.user.id,
      dto.decision,
    );
  }

  @Post('rooms/:roomId/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  markRoomRead(
    @Req() req: AuthenticatedRequest,
    @Param('roomId', ParseUUIDPipe) roomId: string,
  ): Promise<void> {
    return this.chatService.markRoomRead(roomId, req.user.id);
  }

  @Delete('rooms/:roomId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  deleteRoom(
    @Req() req: AuthenticatedRequest,
    @Param('roomId', ParseUUIDPipe) roomId: string,
  ): Promise<void> {
    return this.chatService.deleteRoom(roomId, req.user.id);
  }

  @Post('rooms/:roomId/block')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  blockRoom(
    @Req() req: AuthenticatedRequest,
    @Param('roomId', ParseUUIDPipe) roomId: string,
  ): Promise<void> {
    return this.chatService.blockRoom(roomId, req.user.id);
  }

  @Post('rooms/:roomId/unblock')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  unblockRoom(
    @Req() req: AuthenticatedRequest,
    @Param('roomId', ParseUUIDPipe) roomId: string,
  ): Promise<void> {
    return this.chatService.unblockRoom(roomId, req.user.id);
  }

  @Get('rooms/:roomId/messages')
  @ApiOkResponse({ type: [ChatMessageDto] })
  listMessages(
    @Req() req: AuthenticatedRequest,
    @Param('roomId', ParseUUIDPipe) roomId: string,
  ): Promise<ChatMessageDto[]> {
    return this.chatService.listMessages(roomId, req.user.id);
  }

  @Post('rooms/:roomId/image-upload-url')
  @ApiCreatedResponse({ type: ChatImageUploadUrlDto })
  createImageUploadUrl(
    @Req() req: AuthenticatedRequest,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Body() dto: ChatImageUploadRequestDto,
  ): Promise<ChatImageUploadUrlDto> {
    return this.chatService.createImageUploadUrl(
      roomId,
      req.user.id,
      dto.contentType,
      dto.contentLength,
    );
  }

  @Post('rooms/:roomId/messages')
  @ApiCreatedResponse({ type: ChatMessageDto })
  sendMessage(
    @Req() req: AuthenticatedRequest,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Body() dto: SendChatMessageDto,
  ): Promise<ChatMessageDto> {
    return this.chatService.sendMessage(
      roomId,
      req.user.id,
      dto.body,
      dto.imageObjectKey,
    );
  }
}
