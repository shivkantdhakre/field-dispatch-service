import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JobStatus } from '@prisma/client';
import type { AppEnvConfig } from '../common/config/env.config';
import {
  addCalendarDays,
  formatDateInTimezone,
  localMidnightToUtc,
} from '../common/utils/timezone.util';
import { LateAlertsService } from '../late-alerts/late-alerts.service';
import { PrismaService } from '../prisma/prisma.service';
import type {
  DashboardCompletionDayDto,
  DashboardStatusCountDto,
  DashboardSummaryResponseDto,
  DashboardTechnicianWorkloadDto,
} from './dto/dashboard-summary-response.dto';

const LIFECYCLE_STATUS_ORDER: JobStatus[] = [
  JobStatus.UNASSIGNED,
  JobStatus.ASSIGNED,
  JobStatus.EN_ROUTE,
  JobStatus.ON_SITE,
  JobStatus.COMPLETED,
];

@Injectable()
export class DashboardService {
  private readonly appTimezone: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly lateAlertsService: LateAlertsService,
    private readonly configService: ConfigService<AppEnvConfig, true>,
  ) {
    this.appTimezone = this.configService.get('APP_TIMEZONE', { infer: true });
  }

  async getSummary(): Promise<DashboardSummaryResponseDto> {
    const clockRows = await this.prisma.$queryRaw<Array<{ now: Date }>>`
      SELECT clock_timestamp() AS "now"
    `;
    const dbNow = clockRows[0]?.now ?? new Date();

    const todayDate = formatDateInTimezone(dbNow, this.appTimezone);
    const fromDate = addCalendarDays(todayDate, -13);
    const tomorrowDate = addCalendarDays(todayDate, 1);

    const rangeStartUtc = localMidnightToUtc(fromDate, this.appTimezone);
    const rangeEndExclusiveUtc = localMidnightToUtc(
      tomorrowDate,
      this.appTimezone,
    );

    const [groupedStatuses, technicianWorkload, completionRows, lateJobs] =
      await Promise.all([
        this.prisma.job.groupBy({
          by: ['status'],
          where: { archivedAt: null },
          _count: { _all: true },
        }),
        this.prisma.$queryRaw<Array<DashboardTechnicianWorkloadDto>>`
          SELECT
            u."id" AS "id",
            u."name" AS "name",
            COUNT(DISTINCT j."id")::int AS "activeJobCount"
          FROM "users" u
          LEFT JOIN "job_assignments" ja
            ON ja."technician_id" = u."id"
            AND ja."unassigned_at" IS NULL
          LEFT JOIN "jobs" j
            ON j."id" = ja."job_id"
            AND j."archived_at" IS NULL
            AND j."status" <> 'COMPLETED'::"JobStatus"
          WHERE u."role" = 'TECHNICIAN'::"UserRole"
            AND u."is_active" = true
          GROUP BY u."id", u."name"
          ORDER BY "activeJobCount" DESC, u."name" ASC, u."id" ASC
        `,
        this.prisma.$queryRaw<Array<{ date: string; count: number }>>`
          SELECT
            TO_CHAR(
              ("completed_at" AT TIME ZONE ${this.appTimezone})::date,
              'YYYY-MM-DD'
            ) AS "date",
            COUNT(*)::int AS "count"
          FROM "jobs"
          WHERE "completed_at" >= ${rangeStartUtc.toISOString()}::timestamptz
            AND "completed_at" < ${rangeEndExclusiveUtc.toISOString()}::timestamptz
          GROUP BY 1
          ORDER BY 1 ASC
        `,
        this.lateAlertsService.countActiveLateAlerts(this.prisma),
      ]);

    const statusCountMap = new Map<JobStatus, number>();
    for (const row of groupedStatuses) {
      statusCountMap.set(row.status, row._count._all);
    }

    const statusBreakdown: DashboardStatusCountDto[] =
      LIFECYCLE_STATUS_ORDER.map((status) => ({
        status,
        count: statusCountMap.get(status) ?? 0,
      }));

    const unassignedJobs = statusCountMap.get(JobStatus.UNASSIGNED) ?? 0;
    const assignedJobs = statusCountMap.get(JobStatus.ASSIGNED) ?? 0;
    const enRouteJobs = statusCountMap.get(JobStatus.EN_ROUTE) ?? 0;
    const onSiteJobs = statusCountMap.get(JobStatus.ON_SITE) ?? 0;

    const activeJobs = unassignedJobs + assignedJobs + enRouteJobs + onSiteJobs;
    const inProgressJobs = enRouteJobs + onSiteJobs;

    const completionCountMap = new Map<string, number>();
    for (const row of completionRows) {
      completionCountMap.set(row.date, row.count);
    }

    const completionTrend: DashboardCompletionDayDto[] = [];
    for (let offset = 0; offset < 14; offset += 1) {
      const date = addCalendarDays(fromDate, offset);
      completionTrend.push({
        date,
        count: completionCountMap.get(date) ?? 0,
      });
    }

    const completedToday = completionCountMap.get(todayDate) ?? 0;

    return {
      timezone: this.appTimezone,
      generatedAt: dbNow.toISOString(),
      todayDate,
      completionWindow: {
        fromDate,
        toDate: todayDate,
      },
      kpis: {
        activeJobs,
        unassignedJobs,
        inProgressJobs,
        completedToday,
        lateJobs,
      },
      statusBreakdown,
      technicianWorkload,
      completionTrend,
    };
  }
}
