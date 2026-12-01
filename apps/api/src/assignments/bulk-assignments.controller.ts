import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { SafeUser } from '../auth/types/authenticated-user';
import { AssignmentsService } from './assignments.service';
import { BulkAssignJobsDto } from './dto/bulk-assign-jobs.dto';
import type { BulkAssignResponseDto } from './dto/bulk-assign-response.dto';

@Controller('jobs')
@Roles(UserRole.DISPATCHER)
export class BulkAssignmentsController {
  constructor(private readonly assignmentsService: AssignmentsService) {}

  @HttpCode(HttpStatus.OK)
  @Post('bulk-assign')
  bulkAssign(
    @Body() dto: BulkAssignJobsDto,
    @CurrentUser() actor: SafeUser,
  ): Promise<BulkAssignResponseDto> {
    return this.assignmentsService.bulkAssign(dto, actor);
  }
}
