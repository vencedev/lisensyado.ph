import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, MinLength } from 'class-validator';

export class SubscriptionPlanDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  programId!: string;

  @ApiProperty()
  programCode!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  pricePhp!: number;

  @ApiProperty()
  durationDays!: number;

  @ApiProperty()
  qrImageUrl!: string;
}

export class SubscriptionDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  programId!: string;

  @ApiProperty()
  programCode!: string;

  @ApiProperty()
  planName!: string;

  @ApiProperty()
  status!: string;

  @ApiProperty()
  startsAt!: string;

  @ApiProperty()
  endsAt!: string;
}

export class SupportMessageDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ enum: ['reviewee', 'admin'] })
  senderRole!: string;

  @ApiProperty()
  body!: string;

  @ApiProperty()
  createdAt!: string;

  @ApiProperty({ type: String, nullable: true })
  proofId!: string | null;

  @ApiProperty({ type: String, nullable: true })
  proofStatus!: string | null;

  @ApiProperty({ type: String, nullable: true })
  proofImageUrl!: string | null;
}

export class SupportThreadDto {
  @ApiProperty()
  threadId!: string;

  @ApiProperty({ type: [SupportMessageDto] })
  messages!: SupportMessageDto[];
}

export class SendSupportMessageDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  body!: string;
}

export class ProofUploadRequestDto {
  @ApiProperty({ example: 'image/png' })
  @IsIn(['image/png', 'image/jpeg', 'image/webp'])
  contentType!: 'image/png' | 'image/jpeg' | 'image/webp';
}

export class ProofUploadUrlDto {
  @ApiProperty()
  uploadUrl!: string;

  @ApiProperty()
  objectKey!: string;
}

export class SubmitPaymentProofDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  planId!: string;

  @ApiProperty()
  @IsString()
  @MinLength(3)
  objectKey!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  note?: string;
}

export class AdminPaymentProofDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  userId!: string;

  @ApiProperty()
  userEmail!: string;

  @ApiProperty()
  userName!: string;

  @ApiProperty()
  planName!: string;

  @ApiProperty()
  pricePhp!: number;

  @ApiProperty()
  status!: string;

  @ApiProperty()
  imageUrl!: string;

  @ApiProperty({ type: String, nullable: true })
  reviewNote!: string | null;

  @ApiProperty()
  createdAt!: string;
}

export class ReviewPaymentProofDto {
  @ApiProperty({ enum: ['approve', 'reject'] })
  @IsIn(['approve', 'reject'])
  decision!: 'approve' | 'reject';

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  note?: string;
}

export class AdminSupportThreadSummaryDto {
  @ApiProperty()
  threadId!: string;

  @ApiProperty()
  userId!: string;

  @ApiProperty()
  userName!: string;

  @ApiProperty()
  userEmail!: string;

  @ApiProperty()
  updatedAt!: string;
}
