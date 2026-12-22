import { ApiProperty } from '@nestjs/swagger';
import { MAX_IMAGE_UPLOAD_BYTES } from '../../common/image-upload.js';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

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
  description!: string;

  @ApiProperty()
  pricePhp!: number;

  @ApiProperty({ enum: ['fixed', 'seasonal'] })
  durationType!: 'fixed' | 'seasonal';

  @ApiProperty({ type: Number, nullable: true })
  durationDays!: number | null;

  @ApiProperty({ type: String, nullable: true, format: 'date' })
  seasonalBoardExamDate!: string | null;

  @ApiProperty({ type: String, nullable: true })
  qrImageUrl!: string | null;

  @ApiProperty({ type: String, nullable: true })
  qrImageDownloadUrl!: string | null;

  @ApiProperty({ type: String, nullable: true })
  paymentLink!: string | null;
}

class SubscriptionPlanFieldsDto {
  @ApiProperty({ maxLength: 80 })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @ApiProperty({ maxLength: 500 })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  description!: string;

  @ApiProperty({ minimum: 0 })
  @IsInt()
  @Min(0)
  pricePhp!: number;

  @ApiProperty({ enum: ['fixed', 'seasonal'] })
  @IsIn(['fixed', 'seasonal'])
  durationType!: 'fixed' | 'seasonal';

  @ApiProperty({ required: false, minimum: 1 })
  @ValidateIf(
    (plan: CreateSubscriptionPlanDto) => plan.durationType === 'fixed',
  )
  @IsInt()
  @Min(1)
  durationDays?: number;

  @ApiProperty({
    required: false,
    format: 'uri',
    example: 'https://pay.example.com/plan',
  })
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(2048)
  paymentLink?: string;

  @ApiProperty({ required: false, minLength: 1 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  imageObjectKey?: string;
}

export class CreateSubscriptionPlanDto extends SubscriptionPlanFieldsDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  programId!: string;
}

export class UpdateSubscriptionPlanDto extends SubscriptionPlanFieldsDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  programId!: string;

  @ApiProperty({ enum: ['link', 'image'] })
  @IsIn(['link', 'image'])
  paymentMethod!: 'link' | 'image';
}

export class PlanImageUploadRequestDto {
  @ApiProperty({ enum: ['image/png', 'image/jpeg', 'image/webp'] })
  @IsIn(['image/png', 'image/jpeg', 'image/webp'])
  contentType!: 'image/png' | 'image/jpeg' | 'image/webp';

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  contentLength!: number;
}

export class PlanImageUploadUrlDto {
  @ApiProperty()
  uploadUrl!: string;

  @ApiProperty()
  objectKey!: string;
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

export class GrantSubscriptionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  planId!: string;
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
  @ApiProperty({ enum: ['image/png', 'image/jpeg', 'image/webp'] })
  @IsIn(['image/png', 'image/jpeg', 'image/webp'])
  contentType!: 'image/png' | 'image/jpeg' | 'image/webp';

  @ApiProperty({ minimum: 1, maximum: MAX_IMAGE_UPLOAD_BYTES })
  @IsInt()
  @Min(1)
  @Max(MAX_IMAGE_UPLOAD_BYTES)
  contentLength!: number;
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
