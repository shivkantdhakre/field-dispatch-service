import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  JobEvent,
  JobEventType,
  JobStatus,
  Prisma,
  UserRole,
} from '@prisma/client';
import type { SafeUser } from '../auth/types/authenticated-user';
import {
  assertJobReadableByActor,
  assertTechnicianActivelyAssigned,
} from '../jobs/job-access.helper';
import { PrismaService } from '../prisma/prisma.service';
import {
  JOB_MUTATION_TX_OPTIONS,
  SchedulingService,
} from '../scheduling/scheduling.service';
import type { CreateJobNoteDto } from './dto/create-job-note.dto';
import type {
  JobEventResponseDto,
  PaginatedJobEventsResponseDto,
} from './dto/job-event-response.dto';
import type { ListJobEventsQueryDto } from './dto/list-job-events-query.dto';

export interface RecordJobEventInput {
  jobId: string;
  actorId: string;
  eventType: JobEventType;
  previousStatus?: JobStatus | null;
  newStatus?: JobStatus | null;
  metadata?: Prisma.InputJsonValue;
}

function toSafeMetadataObject(raw: Prisma.JsonValue): Record<string, unknown> {
  if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  return {};
}

@Injectable()
export class JobEventService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly schedulingService: SchedulingService,
  ) {}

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

  async addNote(
    jobId: string,
    dto: CreateJobNoteDto,
    actor: SafeUser,
  ): Promise<JobEventResponseDto> {
    return this.prisma.$transaction(async (tx) => {
      await this.schedulingService.lockJobRowsForUpdate(tx, [jobId]);

      const job = await tx.job.findUnique({
        where: { id: jobId },
        select: {
          id: true,
          archivedAt: true,
        },
      });

      if (!job) {
        throw new NotFoundException('Job not found');
      }

      if (actor.role === UserRole.TECHNICIAN) {
        await assertTechnicianActivelyAssigned(tx, job.id, actor.id);
      }

      if (job.archivedAt !== null) {
        throw new ConflictException('Archived jobs cannot receive new notes');
      }

      const event = await this.recordEvent(tx, {
        jobId: job.id,
        actorId: actor.id,
        eventType: JobEventType.NOTE_ADDED,
        metadata: {
          note: dto.note,
        },
      });

      return this.mapJobEventToDto({
        ...event,
        actor: {
          id: actor.id,
          name: actor.name,
        },
      });
    }, JOB_MUTATION_TX_OPTIONS);
  }

  async listJobEvents(
    jobId: string,
    query: ListJobEventsQueryDto,
    actor: SafeUser,
  ): Promise<PaginatedJobEventsResponseDto> {
    await assertJobReadableByActor(this.prisma, jobId, actor);

    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const skip = (page - 1) * pageSize;

    const where: Prisma.JobEventWhereInput = query.eventType
      ? { jobId, eventType: query.eventType }
      : { jobId };

    const [events, total] = await Promise.all([
      this.prisma.jobEvent.findMany({
        where,
        orderBy: [{ eventSequence: 'desc' }],
        skip,
        take: pageSize,
        select: {
          id: true,
          jobId: true,
          eventSequence: true,
          eventType: true,
          previousStatus: true,
          newStatus: true,
          metadata: true,
          createdAt: true,
          actor: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      }),
      this.prisma.jobEvent.count({ where }),
    ]);

    return {
      data: events.map((event) => this.mapJobEventToDto(event)),
      meta: {
        page,
        pageSize,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
      },
    };
  }

  private mapJobEventToDto(event: {
    id: string;
    jobId: string;
    eventSequence: number;
    eventType: JobEventType;
    previousStatus: JobStatus | null;
    newStatus: JobStatus | null;
    metadata: Prisma.JsonValue;
    createdAt: Date;
    actor: { id: string; name: string };
  }): JobEventResponseDto {
    return {
      id: event.id,
      jobId: event.jobId,
      eventSequence: event.eventSequence,
      eventType: event.eventType,
      previousStatus: event.previousStatus,
      newStatus: event.newStatus,
      metadata: toSafeMetadataObject(event.metadata),
      createdAt: event.createdAt.toISOString(),
      actor: {
        id: event.actor.id,
        name: event.actor.name,
      },
    };
  }
}
