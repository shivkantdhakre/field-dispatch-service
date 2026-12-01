import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { SafeUser } from '../auth/types/authenticated-user';
import { CreateJobNoteDto } from './dto/create-job-note.dto';
import type {
  JobEventResponseDto,
  PaginatedJobEventsResponseDto,
} from './dto/job-event-response.dto';
import { ListJobEventsQueryDto } from './dto/list-job-events-query.dto';
import { JobEventService } from './job-event.service';

@Controller('jobs/:jobId')
export class JobEventsController {
  constructor(private readonly jobEventService: JobEventService) {}

  @Roles(UserRole.DISPATCHER, UserRole.TECHNICIAN)
  @Post('notes')
  addNote(
    @Param('jobId', new ParseUUIDPipe()) jobId: string,
    @Body() dto: CreateJobNoteDto,
    @CurrentUser() actor: SafeUser,
  ): Promise<JobEventResponseDto> {
    return this.jobEventService.addNote(jobId, dto, actor);
  }

  @Roles(UserRole.DISPATCHER, UserRole.TECHNICIAN)
  @Get('events')
  listEvents(
    @Param('jobId', new ParseUUIDPipe()) jobId: string,
    @Query() query: ListJobEventsQueryDto,
    @CurrentUser() actor: SafeUser,
  ): Promise<PaginatedJobEventsResponseDto> {
    return this.jobEventService.listJobEvents(jobId, query, actor);
  }
}
