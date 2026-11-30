import { IsUUID } from 'class-validator';

export class AssignTechnicianDto {
  @IsUUID('all')
  technicianId!: string;
}
