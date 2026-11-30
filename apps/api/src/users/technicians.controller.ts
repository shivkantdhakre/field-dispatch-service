import { Controller, Get } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { type ActiveTechnicianSummary, UsersService } from './users.service';

@Controller('technicians')
@Roles(UserRole.DISPATCHER)
export class TechniciansController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  listActiveTechnicians(): Promise<ActiveTechnicianSummary[]> {
    return this.usersService.listActiveTechnicians();
  }
}
