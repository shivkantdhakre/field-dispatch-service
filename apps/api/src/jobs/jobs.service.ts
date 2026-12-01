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
import { JobEventService } from '../events/job-event.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  JOB_MUTATION_TX_OPTIONS,
  SchedulingService,
} from '../scheduling/scheduling.service';
import type { CreateJobDto } from './dto/create-job.dto';
import type {
  JobResponseDto,
  PaginatedJobsResponseDto,
} from './dto/job-response.dto';
import type { ListJobsQueryDto } from './dto/list-jobs-query.dto';
import type { ListMyJobsQueryDto } from './dto/list-my-jobs-query.dto';
import type { TransitionJobStatusDto } from './dto/transition-job-status.dto';
import type { UpdateJobDto } from './dto/update-job.dto';
import {
  JOB_RESPONSE_INCLUDE,
  mapJobToResponseDto,
} from './job-response.mapper';

const ALLOWED_LIFECYCLE_TRANSITIONS: Partial<Record<JobStatus, JobStatus>> = {
  [JobStatus.ASSIGNED]: JobStatus.EN_ROUTE,
  [JobStatus.EN_ROUTE]: JobStatus.ON_SITE,
  [JobStatus.ON_SITE]: JobStatus.COMPLETED,
};

@Injectable()
export class JobsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly schedulingService: SchedulingService,
    private readonly jobEventService: JobEventService,
  ) {}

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

      await this.jobEventService.recordEvent(tx, {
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
      });

      return job;
    }, JOB_MUTATION_TX_OPTIONS);

    return mapJobToResponseDto(created);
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
      data: jobs.map((job) => mapJobToResponseDto(job)),
      meta: {
        page,
        pageSize,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
      },
    };
  }

  async listMyJobs(
    query: ListMyJobsQueryDto,
    actor: SafeUser,
  ): Promise<PaginatedJobsResponseDto> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const skip = (page - 1) * pageSize;

    const where: Prisma.JobWhereInput = {
      archivedAt: null,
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
      data: jobs.map((job) => mapJobToResponseDto(job)),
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

    return mapJobToResponseDto(job);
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

    const expectedUpdatedAt =
      dto.expectedUpdatedAt !== undefined
        ? this.parseIsoDateOrThrow(dto.expectedUpdatedAt, 'expectedUpdatedAt')
        : undefined;

    const updated = await this.prisma.$transaction(async (tx) => {
      // Steps 2-3: Lock target job row in ascending UUID order
      await this.schedulingService.lockJobRowsForUpdate(tx, [id]);

      // Steps 4-5: Reload locked job and active assignments
      const existing = await tx.job.findUnique({
        where: { id },
        include: JOB_RESPONSE_INCLUDE,
      });

      if (!existing) {
        throw new NotFoundException('Job not found');
      }

      if (
        expectedUpdatedAt !== undefined &&
        expectedUpdatedAt.getTime() !== existing.updatedAt.getTime()
      ) {
        throw new ConflictException(
          'Job was modified concurrently. Refresh and retry your edit.',
        );
      }

      if (existing.archivedAt !== null) {
        throw new ConflictException(
          'Archived jobs must be restored before editing',
        );
      }

      if (
        existing.status === JobStatus.COMPLETED &&
        (dto.scheduledStartAt !== undefined ||
          dto.estimatedDurationMinutes !== undefined)
      ) {
        throw new ConflictException(
          'Scheduled start time and estimated duration cannot be modified on a completed job',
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

      // Steps 6-8: Only when the scheduled window changes AND technicians are assigned,
      // lock affected technician user rows in sorted UUID order and validate overlaps.
      if (scheduleChanged && existing.assignments.length > 0) {
        const activeTechIds = existing.assignments.map(
          (assignment) => assignment.technician.id,
        );
        await this.schedulingService.lockTechnicianRowsForUpdate(
          tx,
          activeTechIds,
        );

        const currentActiveAssignments = await tx.jobAssignment.findMany({
          where: { jobId: id, unassignedAt: null },
          select: { technicianId: true },
        });

        await this.schedulingService.assertNoScheduleConflicts(tx, {
          technicianIds: currentActiveAssignments.map((a) => a.technicianId),
          scheduledStartAt: parsedStartAt ?? existing.scheduledStartAt,
          estimatedDurationMinutes:
            dto.estimatedDurationMinutes ?? existing.estimatedDurationMinutes,
          excludeJobId: id,
        });
      }

      const nextScheduleVersion = scheduleChanged
        ? existing.scheduleVersion + 1
        : existing.scheduleVersion;

      if (scheduleChanged) {
        updateData.scheduleVersion = nextScheduleVersion;
      }

      // Step 9: Persist update and immutable event atomically
      const saved = await tx.job.update({
        where: { id },
        data: updateData,
        include: JOB_RESPONSE_INCLUDE,
      });

      await this.jobEventService.recordEvent(tx, {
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
      });

      // Step 10: Return committed state
      return saved;
    }, JOB_MUTATION_TX_OPTIONS);

    return mapJobToResponseDto(updated);
  }

  async archive(id: string, actor: SafeUser): Promise<JobResponseDto> {
    const archived = await this.prisma.$transaction(async (tx) => {
      await this.schedulingService.lockJobRowsForUpdate(tx, [id]);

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

      await this.jobEventService.recordEvent(tx, {
        jobId: saved.id,
        actorId: actor.id,
        eventType: JobEventType.JOB_ARCHIVED,
        metadata: {
          archivedAt: archivedAt.toISOString(),
        },
      });

      return saved;
    }, JOB_MUTATION_TX_OPTIONS);

    return mapJobToResponseDto(archived);
  }

  async restore(id: string, actor: SafeUser): Promise<JobResponseDto> {
    const restored = await this.prisma.$transaction(async (tx) => {
      // Steps 2-3: Lock target job row first
      await this.schedulingService.lockJobRowsForUpdate(tx, [id]);

      // Steps 4-5: Reload job and active assignments
      const existing = await tx.job.findUnique({
        where: { id },
        include: JOB_RESPONSE_INCLUDE,
      });

      if (!existing) {
        throw new NotFoundException('Job not found');
      }

      if (existing.archivedAt === null) {
        throw new ConflictException('Job is not archived');
      }

      // Steps 6-8: Restoring a non-completed assigned job re-activates its availability
      // consumption, so lock assigned technicians in sorted UUID order and check overlaps.
      if (
        existing.status !== JobStatus.COMPLETED &&
        existing.assignments.length > 0
      ) {
        const activeTechIds = existing.assignments.map(
          (assignment) => assignment.technician.id,
        );
        await this.schedulingService.lockTechnicianRowsForUpdate(
          tx,
          activeTechIds,
        );

        const currentActiveAssignments = await tx.jobAssignment.findMany({
          where: { jobId: id, unassignedAt: null },
          select: { technicianId: true },
        });

        await this.schedulingService.assertNoScheduleConflicts(tx, {
          technicianIds: currentActiveAssignments.map((a) => a.technicianId),
          scheduledStartAt: existing.scheduledStartAt,
          estimatedDurationMinutes: existing.estimatedDurationMinutes,
          excludeJobId: id,
        });
      }

      const saved = await tx.job.update({
        where: { id },
        data: { archivedAt: null },
        include: JOB_RESPONSE_INCLUDE,
      });

      await this.jobEventService.recordEvent(tx, {
        jobId: saved.id,
        actorId: actor.id,
        eventType: JobEventType.JOB_RESTORED,
        metadata: {
          previousArchivedAt: existing.archivedAt.toISOString(),
        },
      });

      return saved;
    }, JOB_MUTATION_TX_OPTIONS);

    return mapJobToResponseDto(restored);
  }

  async transitionStatus(
    id: string,
    dto: TransitionJobStatusDto,
    actor: SafeUser,
  ): Promise<JobResponseDto> {
    if (actor.role !== UserRole.TECHNICIAN) {
      throw new ForbiddenException(
        'Only technicians can perform job lifecycle transitions',
      );
    }

    const expectedUpdatedAt = this.parseIsoDateOrThrow(
      dto.expectedUpdatedAt,
      'expectedUpdatedAt',
    );

    const updated = await this.prisma.$transaction(async (tx) => {
      await this.schedulingService.lockJobRowsForUpdate(tx, [id]);

      const existing = await tx.job.findUnique({
        where: { id },
        include: JOB_RESPONSE_INCLUDE,
      });

      if (!existing) {
        throw new NotFoundException('Job not found');
      }

      const activeAssignments = await tx.jobAssignment.findMany({
        where: { jobId: id, unassignedAt: null },
        select: { id: true, technicianId: true },
      });

      const isAssignedToActor = activeAssignments.some(
        (assignment) => assignment.technicianId === actor.id,
      );
      if (!isAssignedToActor) {
        throw new NotFoundException('Job not found');
      }

      if (existing.archivedAt !== null) {
        throw new ConflictException(
          'Archived jobs cannot undergo lifecycle transitions',
        );
      }

      if (expectedUpdatedAt.getTime() !== existing.updatedAt.getTime()) {
        throw new ConflictException(
          'Job was modified concurrently. Refresh and retry your status update.',
        );
      }

      if (existing.status === JobStatus.COMPLETED) {
        throw new ConflictException(
          'Completed jobs cannot transition to another status',
        );
      }

      const nextAllowedStatus = ALLOWED_LIFECYCLE_TRANSITIONS[existing.status];
      if (nextAllowedStatus !== dto.status) {
        throw new ConflictException(
          `Invalid lifecycle transition from ${existing.status} to ${dto.status}`,
        );
      }

      if (dto.status !== JobStatus.COMPLETED) {
        if (dto.completionNote !== undefined) {
          throw new BadRequestException(
            'completionNote can only be provided when completing a job',
          );
        }

        const saved = await tx.job.update({
          where: { id: existing.id },
          data: { status: dto.status },
          include: JOB_RESPONSE_INCLUDE,
        });

        await this.jobEventService.recordEvent(tx, {
          jobId: saved.id,
          actorId: actor.id,
          eventType: JobEventType.STATUS_CHANGED,
          previousStatus: existing.status,
          newStatus: dto.status,
          metadata: {
            previousStatus: existing.status,
            newStatus: dto.status,
          },
        });

        return saved;
      }

      const completionNote = dto.completionNote?.trim() ?? '';
      if (!completionNote) {
        throw new BadRequestException(
          'completionNote is required when completing a job',
        );
      }

      // Lock all affected technician rows in sorted UUID order (strictly after job lock)
      // so completion coordinates atomically with concurrent scheduling checks on other jobs.
      const affectedTechIds = activeAssignments.map(
        (assignment) => assignment.technicianId,
      );
      await this.schedulingService.lockTechnicianRowsForUpdate(
        tx,
        affectedTechIds,
      );

      const recheckedAssignments = await tx.jobAssignment.findMany({
        where: { jobId: id, unassignedAt: null },
        select: { technicianId: true },
      });

      if (
        !recheckedAssignments.some(
          (assignment) => assignment.technicianId === actor.id,
        )
      ) {
        throw new NotFoundException('Job not found');
      }

      const partsCount = await tx.partUsage.count({
        where: { jobId: existing.id },
      });
      if (partsCount < 1) {
        throw new ConflictException(
          'At least one part used must be recorded before completing a job',
        );
      }

      const completedAt =
        await this.schedulingService.getTransactionTimestamp(tx);

      const saved = await tx.job.update({
        where: { id: existing.id },
        data: {
          status: JobStatus.COMPLETED,
          completionNote,
          completedAt,
        },
        include: JOB_RESPONSE_INCLUDE,
      });

      await this.jobEventService.recordEvent(tx, {
        jobId: saved.id,
        actorId: actor.id,
        eventType: JobEventType.JOB_COMPLETED,
        previousStatus: JobStatus.ON_SITE,
        newStatus: JobStatus.COMPLETED,
        metadata: {
          completionNote,
          completedAt: completedAt.toISOString(),
          partsCount,
        },
      });

      return saved;
    }, JOB_MUTATION_TX_OPTIONS);

    return mapJobToResponseDto(updated);
  }

  private parseIsoDateOrThrow(raw: string, fieldName: string): Date {
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException(`${fieldName} is not a valid date`);
    }
    return parsed;
  }
}
