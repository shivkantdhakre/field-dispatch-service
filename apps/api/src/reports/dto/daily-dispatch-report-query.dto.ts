import { Transform } from 'class-transformer';
import { IsOptional, IsString, Matches } from 'class-validator';

const CALENDAR_DATE_SYNTAX = /^\d{4}-\d{2}-\d{2}$/;

export class DailyDispatchReportQueryDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Matches(CALENDAR_DATE_SYNTAX, {
    message: 'date must be formatted as YYYY-MM-DD',
  })
  date?: string;
}
