import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { SafeUser } from '../auth/types/authenticated-user';
import { CreateJobDto } from './dto/create-job.dto';
import type {
  JobResponseDto,
  PaginatedJobsResponseDto,
} from './dto/job-response.dto';
import { ListJobsQueryDto } from './dto/list-jobs-query.dto';
import { ListMyJobsQueryDto } from './dto/list-my-jobs-query.dto';
import { TransitionJobStatusDto } from './dto/transition-job-status.dto';
import { UpdateJobDto } from './dto/update-job.dto';
import { JobsService } from './jobs.service';

@Controller('jobs')
export class JobsController {
  constructor(private readonly jobsService: JobsService) {}

  @Roles(UserRole.DISPATCHER)
  @Post()
  create(
    @Body() dto: CreateJobDto,
    @CurrentUser() actor: SafeUser,
  ): Promise<JobResponseDto> {
    return this.jobsService.create(dto, actor);
  }

  @Get()
  list(
    @Query() query: ListJobsQueryDto,
    @CurrentUser() actor: SafeUser,
  ): Promise<PaginatedJobsResponseDto> {
    return this.jobsService.list(query, actor);
  }

  @Roles(UserRole.TECHNICIAN)
  @Get('my')
  listMyJobs(
    @Query() query: ListMyJobsQueryDto,
    @CurrentUser() actor: SafeUser,
  ): Promise<PaginatedJobsResponseDto> {
    return this.jobsService.listMyJobs(query, actor);
  }

  @Get(':id')
  findById(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() actor: SafeUser,
  ): Promise<JobResponseDto> {
    return this.jobsService.findById(id, actor);
  }

  @Roles(UserRole.DISPATCHER)
  @Patch(':id')
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateJobDto,
    @CurrentUser() actor: SafeUser,
  ): Promise<JobResponseDto> {
    return this.jobsService.update(id, dto, actor);
  }

  @Roles(UserRole.TECHNICIAN)
  @Patch(':id/status')
  transitionStatus(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: TransitionJobStatusDto,
    @CurrentUser() actor: SafeUser,
  ): Promise<JobResponseDto> {
    return this.jobsService.transitionStatus(id, dto, actor);
  }

  @Roles(UserRole.DISPATCHER)
  @HttpCode(HttpStatus.OK)
  @Post(':id/archive')
  archive(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() actor: SafeUser,
  ): Promise<JobResponseDto> {
    return this.jobsService.archive(id, actor);
  }

  @Roles(UserRole.DISPATCHER)
  @HttpCode(HttpStatus.OK)
  @Post(':id/restore')
  restore(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() actor: SafeUser,
  ): Promise<JobResponseDto> {
    return this.jobsService.restore(id, actor);
  }
}
