import { IsUUID } from 'class-validator';

export class ReassignTechnicianDto {
  @IsUUID('all')
  technicianId!: string;
}
