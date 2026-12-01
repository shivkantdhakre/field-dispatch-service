import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { JobPriority, JobStatus, Prisma } from '@prisma/client';
import type { SafeUser } from '../auth/types/authenticated-user';
import { PrismaService } from '../prisma/prisma.service';
import {
  computeWindowEnd,
  JOB_MUTATION_TX_OPTIONS,
  SchedulingService,
} from '../scheduling/scheduling.service';
import type { DismissLateAlertDto } from './dto/dismiss-late-alert.dto';
import type {
  DismissLateAlertResponseDto,
  LateAlertItemDto,
  LateAlertTechnicianDto,
  PaginatedLateAlertsResponseDto,
} from './dto/late-alert-response.dto';
import type { ListLateAlertsQueryDto } from './dto/list-late-alerts-query.dto';

interface LateAlertSqlRow {
  jobId: string;
  customerName: string;
  siteAddress: string;
  scheduledStartAt: Date;
  scheduledEndAt: Date;
  estimatedDurationMinutes: number;
  status: JobStatus;
  priority: JobPriority;
  scheduleVersion: number;
  overdueEpochSeconds: number;
  dismissalId: string | null;
  dismissedAt: Date | null;
  dismissedById: string | null;
  dismissedByName: string | null;
}

@Injectable()
export class LateAlertsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly schedulingService: SchedulingService,
  ) {}

  /**
   * Shared late-alert eligibility count used by both the dashboard KPI summary
   * and alert badge metadata. Uses PostgreSQL clock_timestamp() against derived
   * scheduledEndAt = scheduledStartAt + estimatedDurationMinutes.
   */
  async countActiveLateAlerts(
    db: PrismaService | Prisma.TransactionClient = this.prisma,
  ): Promise<number> {
    const rows = await db.$queryRaw<Array<{ count: number }>>`
      WITH clock AS (SELECT clock_timestamp() AS now_ts)
      SELECT COUNT(*)::int AS "count"
      FROM "jobs" j
      CROSS JOIN clock
      LEFT JOIN "late_alert_dismissals" lad
        ON lad."job_id" = j."id"
        AND lad."schedule_version" = j."schedule_version"
      WHERE j."archived_at" IS NULL
        AND j."status" <> 'COMPLETED'::"JobStatus"
        AND clock.now_ts >= (
          j."scheduled_start_at" + (j."estimated_duration_minutes" * INTERVAL '1 minute')
        )
        AND lad."id" IS NULL
    `;

    return rows[0]?.count ?? 0;
  }

  async list(
    query: ListLateAlertsQueryDto,
  ): Promise<PaginatedLateAlertsResponseDto> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const offset = (page - 1) * pageSize;
    const includeDismissed = query.includeDismissed ?? false;

    const dismissalPredicate = includeDismissed
      ? Prisma.empty
      : Prisma.sql`AND lad."id" IS NULL`;

    const [rows, countRows] = await Promise.all([
      this.prisma.$queryRaw<Array<LateAlertSqlRow>>`
        WITH clock AS (SELECT clock_timestamp() AS now_ts)
        SELECT
          j."id" AS "jobId",
          j."customer_name" AS "customerName",
          j."site_address" AS "siteAddress",
          j."scheduled_start_at" AS "scheduledStartAt",
          (
            j."scheduled_start_at" + (j."estimated_duration_minutes" * INTERVAL '1 minute')
          ) AS "scheduledEndAt",
          j."estimated_duration_minutes" AS "estimatedDurationMinutes",
          j."status" AS "status",
          j."priority" AS "priority",
          j."schedule_version" AS "scheduleVersion",
          EXTRACT(
            EPOCH FROM (
              clock.now_ts - (
                j."scheduled_start_at" + (j."estimated_duration_minutes" * INTERVAL '1 minute')
              )
            )
          )::double precision AS "overdueEpochSeconds",
          lad."id" AS "dismissalId",
          lad."dismissed_at" AS "dismissedAt",
          u."id" AS "dismissedById",
          u."name" AS "dismissedByName"
        FROM "jobs" j
        CROSS JOIN clock
        LEFT JOIN "late_alert_dismissals" lad
          ON lad."job_id" = j."id"
          AND lad."schedule_version" = j."schedule_version"
        LEFT JOIN "users" u
          ON u."id" = lad."dismissed_by_id"
        WHERE j."archived_at" IS NULL
          AND j."status" <> 'COMPLETED'::"JobStatus"
          AND clock.now_ts >= (
            j."scheduled_start_at" + (j."estimated_duration_minutes" * INTERVAL '1 minute')
          )
          ${dismissalPredicate}
        ORDER BY
          (j."scheduled_start_at" + (j."estimated_duration_minutes" * INTERVAL '1 minute')) ASC,
          j."scheduled_start_at" ASC,
          j."id" ASC
        LIMIT ${pageSize}
        OFFSET ${offset}
      `,
      this.prisma.$queryRaw<Array<{ count: number }>>`
        WITH clock AS (SELECT clock_timestamp() AS now_ts)
        SELECT COUNT(*)::int AS "count"
        FROM "jobs" j
        CROSS JOIN clock
        LEFT JOIN "late_alert_dismissals" lad
          ON lad."job_id" = j."id"
          AND lad."schedule_version" = j."schedule_version"
        WHERE j."archived_at" IS NULL
          AND j."status" <> 'COMPLETED'::"JobStatus"
          AND clock.now_ts >= (
            j."scheduled_start_at" + (j."estimated_duration_minutes" * INTERVAL '1 minute')
          )
          ${dismissalPredicate}
      `,
    ]);

    const total = countRows[0]?.count ?? 0;
    const jobIds = rows.map((row) => row.jobId);

    const techByJobId = new Map<string, LateAlertTechnicianDto[]>();
    if (jobIds.length > 0) {
      const assignments = await this.prisma.jobAssignment.findMany({
        where: {
          jobId: { in: jobIds },
          unassignedAt: null,
        },
        orderBy: [{ assignedAt: 'asc' }, { id: 'asc' }],
        select: {
          jobId: true,
          technician: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      });

      for (const assignment of assignments) {
        const list = techByJobId.get(assignment.jobId) ?? [];
        list.push({
          id: assignment.technician.id,
          name: assignment.technician.name,
        });
        techByJobId.set(assignment.jobId, list);
      }
    }

    const data: LateAlertItemDto[] = rows.map((row) => {
      const overdueSeconds = Math.max(0, Math.floor(row.overdueEpochSeconds));
      const overdueMinutes = Math.floor(overdueSeconds / 60);
      const isDismissed = row.dismissalId !== null;

      return {
        jobId: row.jobId,
        jobReference: `#${row.jobId.slice(0, 8).toUpperCase()}`,
        customerName: row.customerName,
        siteAddress: row.siteAddress,
        scheduledStartAt: row.scheduledStartAt.toISOString(),
        scheduledEndAt: row.scheduledEndAt.toISOString(),
        estimatedDurationMinutes: row.estimatedDurationMinutes,
        status: row.status,
        priority: row.priority,
        scheduleVersion: row.scheduleVersion,
        overdueMinutes,
        overdueSeconds,
        assignedTechnicians: techByJobId.get(row.jobId) ?? [],
        isDismissed,
        dismissedAt: row.dismissedAt ? row.dismissedAt.toISOString() : null,
        dismissedBy:
          isDismissed && row.dismissedById && row.dismissedByName
            ? { id: row.dismissedById, name: row.dismissedByName }
            : null,
      };
    });

    return {
      data,
      meta: {
        page,
        pageSize,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
      },
    };
  }

  async dismiss(
    jobId: string,
    dto: DismissLateAlertDto,
    actor: SafeUser,
  ): Promise<DismissLateAlertResponseDto> {
    return this.prisma.$transaction(async (tx) => {
      await this.schedulingService.lockJobRowsForUpdate(tx, [jobId]);

      const job = await tx.job.findUnique({
        where: { id: jobId },
        select: {
          id: true,
          archivedAt: true,
          status: true,
          scheduledStartAt: true,
          estimatedDurationMinutes: true,
          scheduleVersion: true,
        },
      });

      if (!job) {
        throw new NotFoundException('Job not found');
      }

      if (job.archivedAt !== null) {
        throw new ConflictException(
          'Archived jobs are not eligible for late alerts',
        );
      }

      if (job.status === JobStatus.COMPLETED) {
        throw new ConflictException(
          'Completed jobs are not eligible for late alerts',
        );
      }

      const dbNow = await this.schedulingService.getTransactionTimestamp(tx);
      const scheduledEndAt = computeWindowEnd(
        job.scheduledStartAt,
        job.estimatedDurationMinutes,
      );

      if (dbNow.getTime() < scheduledEndAt.getTime()) {
        throw new ConflictException(
          'Job has not passed its scheduled end time',
        );
      }

      if (dto.scheduleVersion !== job.scheduleVersion) {
        throw new ConflictException({
          statusCode: 409,
          error: 'Conflict',
          code: 'STALE_SCHEDULE_VERSION',
          message: `Job schedule version changed (expected v${dto.scheduleVersion}, current v${job.scheduleVersion}). Refresh alerts and try again.`,
          currentScheduleVersion: job.scheduleVersion,
        });
      }

      const inserted = await tx.$queryRaw<
        Array<{
          id: string;
          jobId: string;
          scheduleVersion: number;
          dismissedById: string;
          dismissedAt: Date;
        }>
      >`
        INSERT INTO "late_alert_dismissals" (
          "id",
          "job_id",
          "schedule_version",
          "dismissed_by_id",
          "dismissed_at"
        )
        VALUES (
          gen_random_uuid(),
          ${job.id}::uuid,
          ${job.scheduleVersion},
          ${actor.id}::uuid,
          clock_timestamp()
        )
        ON CONFLICT ("job_id", "schedule_version") DO NOTHING
        RETURNING
          "id",
          "job_id" AS "jobId",
          "schedule_version" AS "scheduleVersion",
          "dismissed_by_id" AS "dismissedById",
          "dismissed_at" AS "dismissedAt"
      `;

      const created = inserted[0];
      if (created) {
        return {
          id: created.id,
          jobId: created.jobId,
          scheduleVersion: created.scheduleVersion,
          dismissedAt: created.dismissedAt.toISOString(),
          dismissedBy: {
            id: actor.id,
            name: actor.name,
          },
          alreadyDismissed: false,
        };
      }

      const existing = await tx.lateAlertDismissal.findUniqueOrThrow({
        where: {
          jobId_scheduleVersion: {
            jobId: job.id,
            scheduleVersion: job.scheduleVersion,
          },
        },
        select: {
          id: true,
          jobId: true,
          scheduleVersion: true,
          dismissedAt: true,
          dismissedBy: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      });

      return {
        id: existing.id,
        jobId: existing.jobId,
        scheduleVersion: existing.scheduleVersion,
        dismissedAt: existing.dismissedAt.toISOString(),
        dismissedBy: existing.dismissedBy,
        alreadyDismissed: true,
      };
    }, JOB_MUTATION_TX_OPTIONS);
  }
}
