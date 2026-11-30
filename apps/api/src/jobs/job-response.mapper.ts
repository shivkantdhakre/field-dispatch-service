import { Prisma } from '@prisma/client';
import type { JobResponseDto } from './dto/job-response.dto';

export const JOB_RESPONSE_INCLUDE = {
  createdBy: {
    select: {
      id: true,
      name: true,
    },
  },
  assignments: {
    where: { unassignedAt: null },
    orderBy: [{ assignedAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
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

export type JobWithRelations = Prisma.JobGetPayload<{
  include: typeof JOB_RESPONSE_INCLUDE;
}>;

export function mapJobToResponseDto(job: JobWithRelations): JobResponseDto {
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
      assignmentId: assignment.id,
      id: assignment.technician.id,
      name: assignment.technician.name,
      assignedAt: assignment.assignedAt.toISOString(),
    })),
  };
}
