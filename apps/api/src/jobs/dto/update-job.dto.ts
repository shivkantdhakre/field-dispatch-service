import { JobPriority } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const ISO_DATETIME_WITH_TIME_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$/;

export class UpdateJobDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  customerName?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  siteAddress?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  description?: string;

  @IsOptional()
  @IsEnum(JobPriority)
  priority?: JobPriority;

  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(ISO_DATETIME_WITH_TIME_PATTERN, {
    message:
      'scheduledStartAt must be an ISO-8601 date-time string including time and timezone offset (e.g. 2026-12-05T09:00:00+05:30)',
  })
  scheduledStartAt?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1440)
  estimatedDurationMinutes?: number;

  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(ISO_DATETIME_WITH_TIME_PATTERN, {
    message: 'expectedUpdatedAt must be an ISO-8601 date-time string',
  })
  expectedUpdatedAt?: string;
}
