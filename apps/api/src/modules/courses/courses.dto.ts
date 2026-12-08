import { ApiProperty } from '@nestjs/swagger';
import { ArrayMinSize, IsArray, IsDateString, IsUUID } from 'class-validator';

export class SubjectDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  sortOrder!: number;
}

export class ProgramDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  description!: string;

  @ApiProperty({ type: [SubjectDto] })
  subjects!: SubjectDto[];
}

export class RegisterProgramDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  programId!: string;
}

export class ProgramRegistrationDto {
  @ApiProperty()
  programId!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  registeredAt!: string;
}

export class OnboardingDto {
  @ApiProperty({ type: [String], format: 'uuid' })
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  programIds!: string[];

  @ApiProperty({ example: '2027-04-20' })
  @IsDateString()
  targetExamDate!: string;
}
