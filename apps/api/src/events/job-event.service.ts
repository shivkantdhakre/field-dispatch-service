import { Injectable, NotFoundException } from '@nestjs/common';
import { JobEvent, JobEventType, JobStatus, Prisma } from '@prisma/client';

export interface RecordJobEventInput {
  jobId: string;
  actorId: string;
  eventType: JobEventType;
  previousStatus?: JobStatus | null;
  newStatus?: JobStatus | null;
  metadata?: Prisma.InputJsonValue;
}

@Injectable()
export class JobEventService {
  /**
   * Atomically allocates the next monotonic per-job eventSequence inside the
   * caller's active transaction and appends an immutable JobEvent record.
   */
  async recordEvent(
    tx: Prisma.TransactionClient,
    input: RecordJobEventInput,
  ): Promise<JobEvent> {
    const allocatedRows = await tx.$queryRaw<
      Array<{ lastEventSequence: number }>
    >`
      UPDATE "jobs"
      SET "last_event_sequence" = "last_event_sequence" + 1
      WHERE "id" = ${input.jobId}::uuid
      RETURNING "last_event_sequence" AS "lastEventSequence"
    `;

    const allocated = allocatedRows[0];
    if (!allocated) {
      throw new NotFoundException('Job not found');
    }

    return tx.jobEvent.create({
      data: {
        jobId: input.jobId,
        eventSequence: allocated.lastEventSequence,
        actorId: input.actorId,
        eventType: input.eventType,
        previousStatus: input.previousStatus ?? null,
        newStatus: input.newStatus ?? null,
        metadata: input.metadata ?? {},
      },
    });
  }
}
