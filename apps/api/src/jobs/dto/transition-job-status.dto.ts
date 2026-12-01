import { JobStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsISO8601,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

const ISO_DATETIME_WITH_TIME_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$/;

export class TransitionJobStatusDto {
  @IsEnum(JobStatus)
  status!: JobStatus;

  @IsISO8601({ strict: true })
  @Matches(ISO_DATETIME_WITH_TIME_PATTERN, {
    message: 'expectedUpdatedAt must be an ISO-8601 date-time string',
  })
  expectedUpdatedAt!: string;

  @ValidateIf((dto: TransitionJobStatusDto) => dto.completionNote !== undefined)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(4000)
  completionNote?: string;
}
