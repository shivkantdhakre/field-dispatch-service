import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, UserRole } from '@prisma/client';
import type { AppEnvConfig } from '../common/config/env.config';

export const JOB_MUTATION_TX_OPTIONS = {
  timeout: 10_000,
} as const;

export interface LockedTechnicianRow {
  id: string;
  name: string;
  role: UserRole;
  isActive: boolean;
}

export interface ScheduleConflictRow {
  technicianId: string;
  technicianName: string;
  conflictingJobId: string;
  conflictingCustomerName: string;
  conflictingScheduledStartAt: Date;
  conflictingDurationMinutes: number;
}

export interface ScheduleConflictDetail {
  technicianId: string;
  technicianName: string;
  conflictingJobId: string;
  conflictingCustomerName: string;
  conflictingScheduledStartAt: string;
  conflictingDurationMinutes: number;
  conflictingScheduledEndAt: string;
  reason: string;
}

/**
 * Normalizes UUID strings to lowercase, deduplicates, and sorts them
 * lexicographically to guarantee a global lock-acquisition order.
 */
export function normalizeSortedUuids(ids: Iterable<string>): string[] {
  const unique = new Set<string>();
  for (const rawId of ids) {
    const normalized = rawId.trim().toLowerCase();
    if (normalized) {
      unique.add(normalized);
    }
  }
  return Array.from(unique).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

export function computeWindowEnd(start: Date, durationMinutes: number): Date {
  return new Date(start.getTime() + durationMinutes * 60_000);
}

/**
 * Evaluates half-open interval overlap: [startA, endA) overlaps [startB, endB)
 * iff startA < endB && endA > startB.
 */
export function doHalfOpenWindowsOverlap(
  startA: Date,
  endA: Date,
  startB: Date,
  endB: Date,
): boolean {
  return startA.getTime() < endB.getTime() && endA.getTime() > startB.getTime();
}

@Injectable()
export class SchedulingService {
  private readonly appTimezone: string;

  constructor(
    private readonly configService: ConfigService<AppEnvConfig, true>,
  ) {
    this.appTimezone = this.configService.get('APP_TIMEZONE', { infer: true });
  }

  /**
   * Acquires PostgreSQL FOR UPDATE row locks on target jobs in ascending UUID order.
   * Throws 404 if any requested job does not exist.
   */
  async lockJobRowsForUpdate(
    tx: Prisma.TransactionClient,
    jobIds: Iterable<string>,
  ): Promise<string[]> {
    const sortedJobIds = normalizeSortedUuids(jobIds);
    if (sortedJobIds.length === 0) {
      return [];
    }

    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "jobs"
      WHERE "id" = ANY(${sortedJobIds}::uuid[])
      ORDER BY "id" ASC
      FOR UPDATE
    `;

    if (rows.length !== sortedJobIds.length) {
      throw new NotFoundException('Job not found');
    }

    return rows.map((row) => row.id);
  }

  /**
   * Acquires PostgreSQL FOR UPDATE row locks on affected technician user rows
   * in ascending UUID order, returning a map keyed by normalized lowercase UUID.
   */
  async lockTechnicianRowsForUpdate(
    tx: Prisma.TransactionClient,
    technicianIds: Iterable<string>,
  ): Promise<Map<string, LockedTechnicianRow>> {
    const sortedTechIds = normalizeSortedUuids(technicianIds);
    const result = new Map<string, LockedTechnicianRow>();

    if (sortedTechIds.length === 0) {
      return result;
    }

    const rows = await tx.$queryRaw<Array<LockedTechnicianRow>>`
      SELECT
        "id",
        "name",
        "role",
        "is_active" AS "isActive"
      FROM "users"
      WHERE "id" = ANY(${sortedTechIds}::uuid[])
      ORDER BY "id" ASC
      FOR UPDATE
    `;

    for (const row of rows) {
      result.set(row.id.toLowerCase(), row);
    }

    return result;
  }

  /**
   * Returns PostgreSQL's current wall-clock timestamp inside the active transaction
   * so assigned_at and unassigned_at are stamped consistently by the DB clock.
   */
  async getTransactionTimestamp(tx: Prisma.TransactionClient): Promise<Date> {
    const rows = await tx.$queryRaw<Array<{ now: Date }>>`
      SELECT clock_timestamp() AS "now"
    `;
    return rows[0]?.now ?? new Date();
  }

  /**
   * Queries all committed active assignments for the given technicians on other
   * non-archived, non-completed jobs whose half-open window [start, end) overlaps
   * the candidate window. Must be called AFTER locking job & technician rows.
   */
  async findScheduleConflicts(
    tx: Prisma.TransactionClient,
    params: {
      technicianIds: Iterable<string>;
      scheduledStartAt: Date;
      estimatedDurationMinutes: number;
      excludeJobId: string;
    },
  ): Promise<ScheduleConflictRow[]> {
    const sortedTechIds = normalizeSortedUuids(params.technicianIds);
    if (sortedTechIds.length === 0) {
      return [];
    }

    const candidateStartIso = params.scheduledStartAt.toISOString();
    const candidateEndIso = computeWindowEnd(
      params.scheduledStartAt,
      params.estimatedDurationMinutes,
    ).toISOString();

    return tx.$queryRaw<Array<ScheduleConflictRow>>`
      SELECT
        ja."technician_id" AS "technicianId",
        u."name" AS "technicianName",
        j."id" AS "conflictingJobId",
        j."customer_name" AS "conflictingCustomerName",
        j."scheduled_start_at" AS "conflictingScheduledStartAt",
        j."estimated_duration_minutes" AS "conflictingDurationMinutes"
      FROM "job_assignments" ja
      INNER JOIN "jobs" j ON j."id" = ja."job_id"
      INNER JOIN "users" u ON u."id" = ja."technician_id"
      WHERE ja."technician_id" = ANY(${sortedTechIds}::uuid[])
        AND ja."unassigned_at" IS NULL
        AND j."id" <> ${params.excludeJobId}::uuid
        AND j."archived_at" IS NULL
        AND j."status" <> 'COMPLETED'::"JobStatus"
        AND j."scheduled_start_at" < ${candidateEndIso}::timestamptz
        AND (
          j."scheduled_start_at" + (j."estimated_duration_minutes" * INTERVAL '1 minute')
        ) > ${candidateStartIso}::timestamptz
      ORDER BY ja."technician_id" ASC, j."scheduled_start_at" ASC, j."id" ASC
    `;
  }

  async assertNoScheduleConflicts(
    tx: Prisma.TransactionClient,
    params: {
      technicianIds: Iterable<string>;
      scheduledStartAt: Date;
      estimatedDurationMinutes: number;
      excludeJobId: string;
    },
  ): Promise<void> {
    const conflicts = await this.findScheduleConflicts(tx, params);
    if (conflicts.length > 0) {
      throw this.buildConflictException(conflicts);
    }
  }

  buildConflictException(conflicts: ScheduleConflictRow[]): ConflictException {
    const details: ScheduleConflictDetail[] = conflicts.map((conflict) => {
      const endAt = computeWindowEnd(
        conflict.conflictingScheduledStartAt,
        conflict.conflictingDurationMinutes,
      );
      const windowLabel = this.formatWindowInTimezone(
        conflict.conflictingScheduledStartAt,
        endAt,
      );
      const shortId = `#${conflict.conflictingJobId.slice(0, 8).toUpperCase()}`;
      const reason =
        `${conflict.technicianName} is already assigned to ` +
        `"${conflict.conflictingCustomerName}" (${shortId}) ` +
        `from ${windowLabel} (${this.appTimezone}).`;

      return {
        technicianId: conflict.technicianId,
        technicianName: conflict.technicianName,
        conflictingJobId: conflict.conflictingJobId,
        conflictingCustomerName: conflict.conflictingCustomerName,
        conflictingScheduledStartAt:
          conflict.conflictingScheduledStartAt.toISOString(),
        conflictingDurationMinutes: conflict.conflictingDurationMinutes,
        conflictingScheduledEndAt: endAt.toISOString(),
        reason,
      };
    });

    const primary = details[0];
    const message =
      details.length === 1
        ? primary.reason
        : `${primary.reason} (+${details.length - 1} additional scheduling conflict${details.length - 1 === 1 ? '' : 's'})`;

    return new ConflictException({
      statusCode: 409,
      error: 'Conflict',
      code: 'SCHEDULING_CONFLICT',
      message,
      conflict: primary,
      conflicts: details,
    });
  }

  private formatWindowInTimezone(start: Date, end: Date): string {
    const dateFormatter = new Intl.DateTimeFormat('en-IN', {
      timeZone: this.appTimezone,
      year: 'numeric',
      month: 'short',
      day: '2-digit',
    });
    const timeFormatter = new Intl.DateTimeFormat('en-IN', {
      timeZone: this.appTimezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });

    return `${dateFormatter.format(start)}, ${timeFormatter.format(start)} – ${timeFormatter.format(end)}`;
  }
}
