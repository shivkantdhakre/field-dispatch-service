import {
  Body,
  Controller,
  Delete,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { SafeUser } from '../auth/types/authenticated-user';
import type { JobResponseDto } from '../jobs/dto/job-response.dto';
import { AssignmentsService } from './assignments.service';
import { AssignTechnicianDto } from './dto/assign-technician.dto';
import { ReassignTechnicianDto } from './dto/reassign-technician.dto';

@Controller('jobs/:jobId/assignments')
@Roles(UserRole.DISPATCHER)
export class AssignmentsController {
  constructor(private readonly assignmentsService: AssignmentsService) {}

  @Post()
  assign(
    @Param('jobId', new ParseUUIDPipe()) jobId: string,
    @Body() dto: AssignTechnicianDto,
    @CurrentUser() actor: SafeUser,
  ): Promise<JobResponseDto> {
    return this.assignmentsService.assign(jobId, dto, actor);
  }

  @Delete(':assignmentId')
  unassign(
    @Param('jobId', new ParseUUIDPipe()) jobId: string,
    @Param('assignmentId', new ParseUUIDPipe()) assignmentId: string,
    @CurrentUser() actor: SafeUser,
  ): Promise<JobResponseDto> {
    return this.assignmentsService.unassign(jobId, assignmentId, actor);
  }

  @Patch(':assignmentId')
  reassign(
    @Param('jobId', new ParseUUIDPipe()) jobId: string,
    @Param('assignmentId', new ParseUUIDPipe()) assignmentId: string,
    @Body() dto: ReassignTechnicianDto,
    @CurrentUser() actor: SafeUser,
  ): Promise<JobResponseDto> {
    return this.assignmentsService.reassign(jobId, assignmentId, dto, actor);
  }
}
