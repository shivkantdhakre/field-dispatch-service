import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';

const DECIMAL_10_2_SYNTAX_PATTERN = /^\d{1,10}(?:\.\d{1,2})?$/;

export class CreatePartUsageDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  partName!: string;

  @Transform(({ value }: { value: unknown }) => {
    if (typeof value === 'string') {
      return value.trim();
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value.toString();
    }
    return value;
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  @Matches(DECIMAL_10_2_SYNTAX_PATTERN, {
    message:
      'quantity must be a positive decimal number with at most 2 fractional digits (max 99999999.99)',
  })
  quantity!: string;
}
