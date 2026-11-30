import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { JobEventType, JobStatus, UserRole } from '@prisma/client';
import type { SafeUser } from '../auth/types/authenticated-user';
import type { JobResponseDto } from '../jobs/dto/job-response.dto';
import {
  JOB_RESPONSE_INCLUDE,
  mapJobToResponseDto,
} from '../jobs/job-response.mapper';
import { PrismaService } from '../prisma/prisma.service';
import {
  JOB_MUTATION_TX_OPTIONS,
  normalizeSortedUuids,
  SchedulingService,
} from '../scheduling/scheduling.service';
import type { AssignTechnicianDto } from './dto/assign-technician.dto';
import type { ReassignTechnicianDto } from './dto/reassign-technician.dto';

@Injectable()
export class AssignmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly schedulingService: SchedulingService,
  ) {}

  async assign(
    jobId: string,
    dto: AssignTechnicianDto,
    actor: SafeUser,
  ): Promise<JobResponseDto> {
    const normalizedTechId = dto.technicianId.trim().toLowerCase();

    return this.prisma.$transaction(async (tx) => {
      // Steps 2-3: Lock target job row in ascending UUID order
      await this.schedulingService.lockJobRowsForUpdate(tx, [jobId]);

      // Steps 4-5: Reload locked job and its active assignments
      const job = await tx.job.findUnique({
        where: { id: jobId },
        include: JOB_RESPONSE_INCLUDE,
      });

      if (!job) {
        throw new NotFoundException('Job not found');
      }

      if (job.archivedAt !== null) {
        throw new ConflictException(
          'Archived jobs cannot receive technician assignments',
        );
      }

      if (job.status === JobStatus.COMPLETED) {
        throw new ConflictException(
          'Completed jobs cannot receive technician assignments',
        );
      }

      // Steps 6-7: Collect all affected technicians and lock them in sorted UUID order
      const affectedTechIds = normalizeSortedUuids([
        ...job.assignments.map((assignment) => assignment.technician.id),
        normalizedTechId,
      ]);
      const lockedUsers =
        await this.schedulingService.lockTechnicianRowsForUpdate(
          tx,
          affectedTechIds,
        );

      const targetTech = lockedUsers.get(normalizedTechId);
      if (!targetTech) {
        throw new NotFoundException('Technician not found');
      }
      if (targetTech.role !== UserRole.TECHNICIAN) {
        throw new BadRequestException(
          'Only users with the TECHNICIAN role can be assigned to jobs',
        );
      }
      if (!targetTech.isActive) {
        throw new ConflictException(
          'Inactive technicians cannot receive new job assignments',
        );
      }

      // Step 8: Re-read active assignments and validate half-open schedule overlaps
      const currentActiveAssignments = await tx.jobAssignment.findMany({
        where: { jobId, unassignedAt: null },
        select: { id: true, technicianId: true },
      });

      if (
        currentActiveAssignments.some(
          (assignment) =>
            assignment.technicianId.toLowerCase() === normalizedTechId,
        )
      ) {
        throw new ConflictException(
          'Technician is already assigned to this job',
        );
      }

      await this.schedulingService.assertNoScheduleConflicts(tx, {
        technicianIds: [targetTech.id],
        scheduledStartAt: job.scheduledStartAt,
        estimatedDurationMinutes: job.estimatedDurationMinutes,
        excludeJobId: job.id,
      });

      // Step 9: Apply assignment, update status if UNASSIGNED, and record immutable event
      const assignedAt =
        await this.schedulingService.getTransactionTimestamp(tx);
      const createdAssignment = await tx.jobAssignment.create({
        data: {
          jobId: job.id,
          technicianId: targetTech.id,
          assignedById: actor.id,
          assignedAt,
        },
      });

      const statusChanged = job.status === JobStatus.UNASSIGNED;
      const nextStatus = statusChanged ? JobStatus.ASSIGNED : job.status;

      const updatedJob = statusChanged
        ? await tx.job.update({
            where: { id: job.id },
            data: { status: JobStatus.ASSIGNED },
            include: JOB_RESPONSE_INCLUDE,
          })
        : await tx.job.findUniqueOrThrow({
            where: { id: job.id },
            include: JOB_RESPONSE_INCLUDE,
          });

      await tx.jobEvent.create({
        data: {
          jobId: job.id,
          actorId: actor.id,
          eventType: JobEventType.TECHNICIAN_ASSIGNED,
          previousStatus: statusChanged ? JobStatus.UNASSIGNED : null,
          newStatus: statusChanged ? nextStatus : null,
          metadata: {
            assignmentId: createdAssignment.id,
            technicianId: targetTech.id,
            technicianName: targetTech.name,
            assignedAt: assignedAt.toISOString(),
            statusChanged,
          },
        },
      });

      // Step 10: Return committed job snapshot
      return mapJobToResponseDto(updatedJob);
    }, JOB_MUTATION_TX_OPTIONS);
  }

  async unassign(
    jobId: string,
    assignmentId: string,
    actor: SafeUser,
  ): Promise<JobResponseDto> {
    return this.prisma.$transaction(async (tx) => {
      // Steps 2-3: Lock target job row
      await this.schedulingService.lockJobRowsForUpdate(tx, [jobId]);

      // Steps 4-5: Reload locked job and target assignment
      const job = await tx.job.findUnique({
        where: { id: jobId },
        include: JOB_RESPONSE_INCLUDE,
      });

      if (!job) {
        throw new NotFoundException('Job not found');
      }

      if (job.archivedAt !== null) {
        throw new ConflictException(
          'Archived jobs cannot have technician assignments modified',
        );
      }

      if (job.status === JobStatus.COMPLETED) {
        throw new ConflictException(
          'Completed jobs cannot have technician assignments modified',
        );
      }

      const targetAssignment = await tx.jobAssignment.findUnique({
        where: { id: assignmentId },
        select: {
          id: true,
          jobId: true,
          technicianId: true,
          assignedAt: true,
          unassignedAt: true,
          technician: {
            select: { id: true, name: true },
          },
        },
      });

      if (!targetAssignment || targetAssignment.jobId !== jobId) {
        throw new NotFoundException('Assignment not found for this job');
      }

      if (targetAssignment.unassignedAt !== null) {
        throw new ConflictException(
          'Technician assignment has already been unassigned',
        );
      }

      // Steps 6-7: Lock all currently assigned technician rows in sorted UUID order
      const affectedTechIds = normalizeSortedUuids([
        ...job.assignments.map((assignment) => assignment.technician.id),
        targetAssignment.technicianId,
      ]);
      await this.schedulingService.lockTechnicianRowsForUpdate(
        tx,
        affectedTechIds,
      );

      // Step 8: Re-read active assignments after locks and enforce Decision 14 policy
      const currentActiveAssignments = await tx.jobAssignment.findMany({
        where: { jobId, unassignedAt: null },
        select: { id: true },
      });

      const remainingCount = currentActiveAssignments.filter(
        (assignment) => assignment.id !== assignmentId,
      ).length;

      if (
        remainingCount === 0 &&
        (job.status === JobStatus.EN_ROUTE || job.status === JobStatus.ON_SITE)
      ) {
        throw new ConflictException(
          'Cannot remove the last technician from an in-progress job. Reassign a replacement technician first.',
        );
      }

      // Step 9: Soft-unassign, revert ASSIGNED -> UNASSIGNED if last tech, write event
      const now = await this.schedulingService.getTransactionTimestamp(tx);
      const unassignedAt = new Date(
        Math.max(now.getTime(), targetAssignment.assignedAt.getTime()),
      );

      await tx.jobAssignment.update({
        where: { id: assignmentId },
        data: {
          unassignedById: actor.id,
          unassignedAt,
        },
      });

      const statusReverted =
        remainingCount === 0 && job.status === JobStatus.ASSIGNED;

      const updatedJob = statusReverted
        ? await tx.job.update({
            where: { id: job.id },
            data: { status: JobStatus.UNASSIGNED },
            include: JOB_RESPONSE_INCLUDE,
          })
        : await tx.job.findUniqueOrThrow({
            where: { id: job.id },
            include: JOB_RESPONSE_INCLUDE,
          });

      await tx.jobEvent.create({
        data: {
          jobId: job.id,
          actorId: actor.id,
          eventType: JobEventType.TECHNICIAN_UNASSIGNED,
          previousStatus: statusReverted ? JobStatus.ASSIGNED : null,
          newStatus: statusReverted ? JobStatus.UNASSIGNED : null,
          metadata: {
            assignmentId: targetAssignment.id,
            technicianId: targetAssignment.technician.id,
            technicianName: targetAssignment.technician.name,
            unassignedAt: unassignedAt.toISOString(),
            remainingTechnicianCount: remainingCount,
            statusChanged: statusReverted,
          },
        },
      });

      // Step 10: Return committed job snapshot
      return mapJobToResponseDto(updatedJob);
    }, JOB_MUTATION_TX_OPTIONS);
  }

  async reassign(
    jobId: string,
    assignmentId: string,
    dto: ReassignTechnicianDto,
    actor: SafeUser,
  ): Promise<JobResponseDto> {
    const normalizedNewTechId = dto.technicianId.trim().toLowerCase();

    return this.prisma.$transaction(async (tx) => {
      // Steps 2-3: Lock target job row
      await this.schedulingService.lockJobRowsForUpdate(tx, [jobId]);

      // Steps 4-5: Reload locked job and target assignment
      const job = await tx.job.findUnique({
        where: { id: jobId },
        include: JOB_RESPONSE_INCLUDE,
      });

      if (!job) {
        throw new NotFoundException('Job not found');
      }

      if (job.archivedAt !== null) {
        throw new ConflictException(
          'Archived jobs cannot have technician assignments modified',
        );
      }

      if (job.status === JobStatus.COMPLETED) {
        throw new ConflictException(
          'Completed jobs cannot have technician assignments modified',
        );
      }

      const targetAssignment = await tx.jobAssignment.findUnique({
        where: { id: assignmentId },
        select: {
          id: true,
          jobId: true,
          technicianId: true,
          assignedAt: true,
          unassignedAt: true,
          technician: {
            select: { id: true, name: true },
          },
        },
      });

      if (!targetAssignment || targetAssignment.jobId !== jobId) {
        throw new NotFoundException('Assignment not found for this job');
      }

      if (targetAssignment.unassignedAt !== null) {
        throw new ConflictException(
          'Cannot reassign an already unassigned record',
        );
      }

      // Steps 6-7: Collect old, active, and replacement technician IDs and lock in sorted UUID order
      const affectedTechIds = normalizeSortedUuids([
        ...job.assignments.map((assignment) => assignment.technician.id),
        targetAssignment.technicianId,
        normalizedNewTechId,
      ]);
      const lockedUsers =
        await this.schedulingService.lockTechnicianRowsForUpdate(
          tx,
          affectedTechIds,
        );

      const replacementTech = lockedUsers.get(normalizedNewTechId);
      if (!replacementTech) {
        throw new NotFoundException('Technician not found');
      }
      if (replacementTech.role !== UserRole.TECHNICIAN) {
        throw new BadRequestException(
          'Only users with the TECHNICIAN role can be assigned to jobs',
        );
      }
      if (!replacementTech.isActive) {
        throw new ConflictException(
          'Inactive technicians cannot receive new job assignments',
        );
      }

      // Step 8: Re-read active assignments and detect duplicate / schedule overlaps
      const currentActiveAssignments = await tx.jobAssignment.findMany({
        where: { jobId, unassignedAt: null },
        select: { id: true, technicianId: true },
      });

      if (
        currentActiveAssignments.some(
          (assignment) =>
            assignment.technicianId.toLowerCase() === normalizedNewTechId,
        )
      ) {
        throw new ConflictException(
          'Replacement technician is already assigned to this job',
        );
      }

      await this.schedulingService.assertNoScheduleConflicts(tx, {
        technicianIds: [replacementTech.id],
        scheduledStartAt: job.scheduledStartAt,
        estimatedDurationMinutes: job.estimatedDurationMinutes,
        excludeJobId: job.id,
      });

      // Step 9: Atomically soft-unassign old assignment, insert new assignment, preserve status, record both events
      const now = await this.schedulingService.getTransactionTimestamp(tx);
      const unassignedAt = new Date(
        Math.max(now.getTime(), targetAssignment.assignedAt.getTime()),
      );
      const assignedAt = unassignedAt;

      await tx.jobAssignment.update({
        where: { id: targetAssignment.id },
        data: {
          unassignedById: actor.id,
          unassignedAt,
        },
      });

      const createdAssignment = await tx.jobAssignment.create({
        data: {
          jobId: job.id,
          technicianId: replacementTech.id,
          assignedById: actor.id,
          assignedAt,
        },
      });

      await tx.jobEvent.create({
        data: {
          jobId: job.id,
          actorId: actor.id,
          eventType: JobEventType.TECHNICIAN_UNASSIGNED,
          metadata: {
            assignmentId: targetAssignment.id,
            technicianId: targetAssignment.technician.id,
            technicianName: targetAssignment.technician.name,
            unassignedAt: unassignedAt.toISOString(),
            reassignedToAssignmentId: createdAssignment.id,
            reassignedToTechnicianId: replacementTech.id,
            reassignedToTechnicianName: replacementTech.name,
            reason: 'reassignment',
          },
        },
      });

      await tx.jobEvent.create({
        data: {
          jobId: job.id,
          actorId: actor.id,
          eventType: JobEventType.TECHNICIAN_ASSIGNED,
          metadata: {
            assignmentId: createdAssignment.id,
            technicianId: replacementTech.id,
            technicianName: replacementTech.name,
            assignedAt: assignedAt.toISOString(),
            reassignedFromAssignmentId: targetAssignment.id,
            reassignedFromTechnicianId: targetAssignment.technician.id,
            reassignedFromTechnicianName: targetAssignment.technician.name,
            reason: 'reassignment',
          },
        },
      });

      const updatedJob = await tx.job.findUniqueOrThrow({
        where: { id: job.id },
        include: JOB_RESPONSE_INCLUDE,
      });

      // Step 10: Return committed job snapshot
      return mapJobToResponseDto(updatedJob);
    }, JOB_MUTATION_TX_OPTIONS);
  }
}
