import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  JobEventType,
  JobPriority,
  JobStatus,
  Prisma,
  UserRole,
} from '@prisma/client';
import type { SafeUser } from '../auth/types/authenticated-user';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateJobDto } from './dto/create-job.dto';
import type {
  JobResponseDto,
  PaginatedJobsResponseDto,
} from './dto/job-response.dto';
import type { ListJobsQueryDto } from './dto/list-jobs-query.dto';
import type { UpdateJobDto } from './dto/update-job.dto';

const JOB_RESPONSE_INCLUDE = {
  createdBy: {
    select: {
      id: true,
      name: true,
    },
  },
  assignments: {
    where: { unassignedAt: null },
    orderBy: { assignedAt: 'asc' },
    select: {
      assignedAt: true,
      technician: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  },
} satisfies Prisma.JobInclude;

type JobWithRelations = Prisma.JobGetPayload<{
  include: typeof JOB_RESPONSE_INCLUDE;
}>;

@Injectable()
export class JobsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    dto: CreateJobDto,
    actor: SafeUser,
  ): Promise<JobResponseDto> {
    const scheduledStartAt = this.parseIsoDateOrThrow(
      dto.scheduledStartAt,
      'scheduledStartAt',
    );
    const priority = dto.priority ?? JobPriority.NORMAL;

    const created = await this.prisma.$transaction(async (tx) => {
      const job = await tx.job.create({
        data: {
          customerName: dto.customerName,
          siteAddress: dto.siteAddress,
          workDescription: dto.description,
          priority,
          scheduledStartAt,
          estimatedDurationMinutes: dto.estimatedDurationMinutes,
          status: JobStatus.UNASSIGNED,
          scheduleVersion: 1,
          createdById: actor.id,
        },
        include: JOB_RESPONSE_INCLUDE,
      });

      await tx.jobEvent.create({
        data: {
          jobId: job.id,
          actorId: actor.id,
          eventType: JobEventType.JOB_CREATED,
          newStatus: JobStatus.UNASSIGNED,
          metadata: {
            customerName: job.customerName,
            siteAddress: job.siteAddress,
            priority: job.priority,
            scheduledStartAt: job.scheduledStartAt.toISOString(),
            estimatedDurationMinutes: job.estimatedDurationMinutes,
            scheduleVersion: job.scheduleVersion,
          },
        },
      });

      return job;
    });

    return this.toResponseDto(created);
  }

  async list(
    query: ListJobsQueryDto,
    actor: SafeUser,
  ): Promise<PaginatedJobsResponseDto> {
    if (
      actor.role === UserRole.TECHNICIAN &&
      query.includeArchived !== undefined
    ) {
      throw new ForbiddenException(
        'Only dispatchers can use the includeArchived filter',
      );
    }

    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const skip = (page - 1) * pageSize;

    const where: Prisma.JobWhereInput =
      actor.role === UserRole.DISPATCHER
        ? query.includeArchived
          ? {}
          : { archivedAt: null }
        : {
            assignments: {
              some: {
                technicianId: actor.id,
                unassignedAt: null,
              },
            },
          };

    const [jobs, total] = await Promise.all([
      this.prisma.job.findMany({
        where,
        orderBy: [
          { scheduledStartAt: 'asc' },
          { createdAt: 'asc' },
          { id: 'asc' },
        ],
        skip,
        take: pageSize,
        include: JOB_RESPONSE_INCLUDE,
      }),
      this.prisma.job.count({ where }),
    ]);

    return {
      data: jobs.map((job) => this.toResponseDto(job)),
      meta: {
        page,
        pageSize,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
      },
    };
  }

  async findById(id: string, actor: SafeUser): Promise<JobResponseDto> {
    const where: Prisma.JobWhereInput =
      actor.role === UserRole.DISPATCHER
        ? { id }
        : {
            id,
            assignments: {
              some: {
                technicianId: actor.id,
                unassignedAt: null,
              },
            },
          };

    const job = await this.prisma.job.findFirst({
      where,
      include: JOB_RESPONSE_INCLUDE,
    });

    if (!job) {
      throw new NotFoundException('Job not found');
    }

    return this.toResponseDto(job);
  }

  async update(
    id: string,
    dto: UpdateJobDto,
    actor: SafeUser,
  ): Promise<JobResponseDto> {
    const hasAnyField =
      dto.customerName !== undefined ||
      dto.siteAddress !== undefined ||
      dto.description !== undefined ||
      dto.priority !== undefined ||
      dto.scheduledStartAt !== undefined ||
      dto.estimatedDurationMinutes !== undefined;

    if (!hasAnyField) {
      throw new BadRequestException(
        'At least one updatable job field must be provided',
      );
    }

    const parsedStartAt =
      dto.scheduledStartAt !== undefined
        ? this.parseIsoDateOrThrow(dto.scheduledStartAt, 'scheduledStartAt')
        : undefined;

    const updated = await this.prisma.$transaction(async (tx) => {
      // Session 3 scheduling extension point:
      // Lock the job row and any actively assigned technicians (in sorted UUID order)
      // before checking half-open interval conflicts when schedule fields change.
      const existing = await tx.job.findUnique({
        where: { id },
        include: JOB_RESPONSE_INCLUDE,
      });

      if (!existing) {
        throw new NotFoundException('Job not found');
      }

      if (existing.status === JobStatus.COMPLETED) {
        throw new ConflictException('Completed jobs cannot be edited');
      }

      if (existing.archivedAt !== null) {
        throw new ConflictException(
          'Archived jobs must be restored before editing',
        );
      }

      const changedFields: string[] = [];
      const changes: Record<string, { before: unknown; after: unknown }> = {};
      const updateData: Prisma.JobUpdateInput = {};

      if (
        dto.customerName !== undefined &&
        dto.customerName !== existing.customerName
      ) {
        changedFields.push('customerName');
        changes.customerName = {
          before: existing.customerName,
          after: dto.customerName,
        };
        updateData.customerName = dto.customerName;
      }

      if (
        dto.siteAddress !== undefined &&
        dto.siteAddress !== existing.siteAddress
      ) {
        changedFields.push('siteAddress');
        changes.siteAddress = {
          before: existing.siteAddress,
          after: dto.siteAddress,
        };
        updateData.siteAddress = dto.siteAddress;
      }

      if (
        dto.description !== undefined &&
        dto.description !== existing.workDescription
      ) {
        changedFields.push('description');
        changes.description = {
          before: existing.workDescription,
          after: dto.description,
        };
        updateData.workDescription = dto.description;
      }

      if (dto.priority !== undefined && dto.priority !== existing.priority) {
        changedFields.push('priority');
        changes.priority = {
          before: existing.priority,
          after: dto.priority,
        };
        updateData.priority = dto.priority;
      }

      let scheduleChanged = false;

      if (
        parsedStartAt !== undefined &&
        parsedStartAt.getTime() !== existing.scheduledStartAt.getTime()
      ) {
        scheduleChanged = true;
        changedFields.push('scheduledStartAt');
        changes.scheduledStartAt = {
          before: existing.scheduledStartAt.toISOString(),
          after: parsedStartAt.toISOString(),
        };
        updateData.scheduledStartAt = parsedStartAt;
      }

      if (
        dto.estimatedDurationMinutes !== undefined &&
        dto.estimatedDurationMinutes !== existing.estimatedDurationMinutes
      ) {
        scheduleChanged = true;
        changedFields.push('estimatedDurationMinutes');
        changes.estimatedDurationMinutes = {
          before: existing.estimatedDurationMinutes,
          after: dto.estimatedDurationMinutes,
        };
        updateData.estimatedDurationMinutes = dto.estimatedDurationMinutes;
      }

      if (changedFields.length === 0) {
        return existing;
      }

      const nextScheduleVersion = scheduleChanged
        ? existing.scheduleVersion + 1
        : existing.scheduleVersion;

      if (scheduleChanged) {
        updateData.scheduleVersion = nextScheduleVersion;
      }

      const saved = await tx.job.update({
        where: { id },
        data: updateData,
        include: JOB_RESPONSE_INCLUDE,
      });

      await tx.jobEvent.create({
        data: {
          jobId: saved.id,
          actorId: actor.id,
          eventType: JobEventType.JOB_UPDATED,
          metadata: {
            changedFields,
            changes: changes as Prisma.InputJsonValue,
            scheduleChanged,
            previousScheduleVersion: existing.scheduleVersion,
            newScheduleVersion: nextScheduleVersion,
          },
        },
      });

      return saved;
    });

    return this.toResponseDto(updated);
  }

  async archive(id: string, actor: SafeUser): Promise<JobResponseDto> {
    const archived = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.job.findUnique({
        where: { id },
        select: { id: true, archivedAt: true },
      });

      if (!existing) {
        throw new NotFoundException('Job not found');
      }

      if (existing.archivedAt !== null) {
        throw new ConflictException('Job is already archived');
      }

      const archivedAt = new Date();

      const saved = await tx.job.update({
        where: { id },
        data: { archivedAt },
        include: JOB_RESPONSE_INCLUDE,
      });

      await tx.jobEvent.create({
        data: {
          jobId: saved.id,
          actorId: actor.id,
          eventType: JobEventType.JOB_ARCHIVED,
          metadata: {
            archivedAt: archivedAt.toISOString(),
          },
        },
      });

      return saved;
    });

    return this.toResponseDto(archived);
  }

  async restore(id: string, actor: SafeUser): Promise<JobResponseDto> {
    const restored = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.job.findUnique({
        where: { id },
        select: { id: true, archivedAt: true },
      });

      if (!existing) {
        throw new NotFoundException('Job not found');
      }

      if (existing.archivedAt === null) {
        throw new ConflictException('Job is not archived');
      }

      const saved = await tx.job.update({
        where: { id },
        data: { archivedAt: null },
        include: JOB_RESPONSE_INCLUDE,
      });

      await tx.jobEvent.create({
        data: {
          jobId: saved.id,
          actorId: actor.id,
          eventType: JobEventType.JOB_RESTORED,
          metadata: {
            previousArchivedAt: existing.archivedAt.toISOString(),
          },
        },
      });

      return saved;
    });

    return this.toResponseDto(restored);
  }

  private parseIsoDateOrThrow(raw: string, fieldName: string): Date {
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException(`${fieldName} is not a valid date`);
    }
    return parsed;
  }

  private toResponseDto(job: JobWithRelations): JobResponseDto {
    return {
      id: job.id,
      customerName: job.customerName,
      siteAddress: job.siteAddress,
      description: job.workDescription,
      priority: job.priority,
      scheduledStartAt: job.scheduledStartAt.toISOString(),
      estimatedDurationMinutes: job.estimatedDurationMinutes,
      status: job.status,
      scheduleVersion: job.scheduleVersion,
      completionNote: job.completionNote,
      completedAt: job.completedAt ? job.completedAt.toISOString() : null,
      archivedAt: job.archivedAt ? job.archivedAt.toISOString() : null,
      createdAt: job.createdAt.toISOString(),
      updatedAt: job.updatedAt.toISOString(),
      createdBy: {
        id: job.createdBy.id,
        name: job.createdBy.name,
      },
      assignedTechnicians: job.assignments.map((assignment) => ({
        id: assignment.technician.id,
        name: assignment.technician.name,
        assignedAt: assignment.assignedAt.toISOString(),
      })),
    };
  }
}
