import { IsInt, Min } from 'class-validator';

export class DismissLateAlertDto {
  @IsInt()
  @Min(1)
  scheduleVersion!: number;
}
