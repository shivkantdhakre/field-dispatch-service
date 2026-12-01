import { NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import type { SafeUser } from '../auth/types/authenticated-user';
import type { PrismaService } from '../prisma/prisma.service';

/**
 * Verifies that a job exists and is readable by the actor, concealing
 * unassigned jobs from technicians with a uniform 404 Not Found response.
 */
export async function assertJobReadableByActor(
  db: PrismaService | Prisma.TransactionClient,
  jobId: string,
  actor: SafeUser,
): Promise<void> {
  const where: Prisma.JobWhereInput =
    actor.role === UserRole.DISPATCHER
      ? { id: jobId }
      : {
          id: jobId,
          assignments: {
            some: {
              technicianId: actor.id,
              unassignedAt: null,
            },
          },
        };

  const found = await db.job.findFirst({
    where,
    select: { id: true },
  });

  if (!found) {
    throw new NotFoundException('Job not found');
  }
}

/**
 * Verifies inside a locked job transaction that a technician holds an active
 * assignment on the target job, returning 404 concealment if not.
 */
export async function assertTechnicianActivelyAssigned(
  tx: Prisma.TransactionClient,
  jobId: string,
  technicianId: string,
): Promise<void> {
  const activeAssignment = await tx.jobAssignment.findFirst({
    where: {
      jobId,
      technicianId,
      unassignedAt: null,
    },
    select: { id: true },
  });

  if (!activeAssignment) {
    throw new NotFoundException('Job not found');
  }
}
