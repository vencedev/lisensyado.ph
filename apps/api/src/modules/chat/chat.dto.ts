import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { MAX_IMAGE_UPLOAD_BYTES } from '../../common/image-upload.js';
import {
  PRESENCE_MODES,
  type PresenceMode,
} from '../../common/presence.js';

export const CHAT_IMAGE_CONTENT_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;

export const MAX_CHAT_IMAGE_BYTES = MAX_IMAGE_UPLOAD_BYTES;

export class ChatUserSummaryDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  displayName!: string;

  @ApiProperty()
  role!: string;

  @ApiProperty({ type: String, nullable: true })
  avatarUrl!: string | null;

  @ApiProperty({ enum: PRESENCE_MODES })
  presenceStatus!: PresenceMode;
}

export class ChatRoomDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ enum: ['global', 'dm', 'group'] })
  kind!: 'global' | 'dm' | 'group';

  @ApiProperty({ type: String, nullable: true })
  slug!: string | null;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: ['pending', 'accepted', 'declined', 'blocked'] })
  membershipStatus!: 'pending' | 'accepted' | 'declined' | 'blocked';

  @ApiProperty()
  canSend!: boolean;

  @ApiProperty()
  isBlocked!: boolean;

  @ApiProperty()
  pendingApprovalCount!: number;

  @ApiProperty()
  unreadCount!: number;

  @ApiProperty({ type: String, nullable: true })
  invitedByName!: string | null;

  @ApiProperty({ type: ChatUserSummaryDto, nullable: true })
  partner!: ChatUserSummaryDto | null;

  @ApiProperty({ type: String, nullable: true })
  lastMessagePreview!: string | null;

  @ApiProperty({ type: String, nullable: true })
  lastMessageAt!: string | null;

  @ApiProperty()
  updatedAt!: string;
}

export class ChatUnreadSummaryDto {
  @ApiProperty()
  unreadChatCount!: number;

  @ApiProperty()
  unreadRoomsCount!: number;

  @ApiProperty()
  pendingRequestCount!: number;
}

export class ChatMessageDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  roomId!: string;

  @ApiProperty()
  senderUserId!: string;

  @ApiProperty()
  senderName!: string;

  @ApiProperty()
  senderRole!: string;

  @ApiProperty({ type: String, nullable: true })
  senderAvatarUrl!: string | null;

  @ApiProperty({ enum: PRESENCE_MODES })
  senderPresenceStatus!: PresenceMode;

  @ApiProperty()
  body!: string;

  @ApiProperty({ type: String, nullable: true })
  imageUrl!: string | null;

  @ApiProperty({ type: Number, nullable: true })
  imageSizeBytes!: number | null;

  @ApiProperty()
  createdAt!: string;
}

export class CreateDmRoomDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  targetUserId!: string;
}

export class CreateGroupRoomDto {
  @ApiProperty({ minLength: 2, maxLength: 60 })
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  name!: string;

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  memberUserIds!: string[];
}

export class RespondChatRequestDto {
  @ApiProperty({ enum: ['accept', 'decline'] })
  @IsIn(['accept', 'decline'])
  decision!: 'accept' | 'decline';
}

export class ChatImageUploadRequestDto {
  @ApiProperty({ enum: CHAT_IMAGE_CONTENT_TYPES })
  @IsIn(CHAT_IMAGE_CONTENT_TYPES)
  contentType!: (typeof CHAT_IMAGE_CONTENT_TYPES)[number];

  @ApiProperty({ minimum: 1, maximum: MAX_CHAT_IMAGE_BYTES })
  @IsInt()
  @Min(1)
  @Max(MAX_CHAT_IMAGE_BYTES)
  contentLength!: number;
}

export class ChatImageUploadUrlDto {
  @ApiProperty()
  uploadUrl!: string;

  @ApiProperty()
  objectKey!: string;

  @ApiProperty()
  maxSizeBytes!: number;
}

export class SendChatMessageDto {
  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  body?: string;

  @ApiPropertyOptional({ maxLength: 512 })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  imageObjectKey?: string;
}
