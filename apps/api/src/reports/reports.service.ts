import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppEnvConfig } from '../common/config/env.config';
import {
  addCalendarDays,
  formatDateInTimezone,
  formatDateTimeInTimezoneForCsv,
  localMidnightToUtc,
  parseCalendarDateParts,
} from '../common/utils/timezone.util';
import {
  JOB_RESPONSE_INCLUDE,
  mapJobToResponseDto,
} from '../jobs/job-response.mapper';
import { PrismaService } from '../prisma/prisma.service';
import { sanitizeCsvTextCell, serializeCsvDocument } from './csv.util';
import type { DailyDispatchReportQueryDto } from './dto/daily-dispatch-report-query.dto';

@Injectable()
export class ReportsService {
  private readonly appTimezone: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService<AppEnvConfig, true>,
  ) {
    this.appTimezone = this.configService.get('APP_TIMEZONE', { infer: true });
  }

  async generateDailyDispatchCsv(query: DailyDispatchReportQueryDto): Promise<{
    date: string;
    filename: string;
    csv: string;
  }> {
    let targetDate: string;
    if (query.date !== undefined) {
      parseCalendarDateParts(query.date, 'date');
      targetDate = query.date;
    } else {
      const clockRows = await this.prisma.$queryRaw<Array<{ now: Date }>>`
        SELECT clock_timestamp() AS "now"
      `;
      const dbNow = clockRows[0]?.now ?? new Date();
      targetDate = formatDateInTimezone(dbNow, this.appTimezone);
    }

    const startUtc = localMidnightToUtc(targetDate, this.appTimezone, 'date');
    const nextLocalDate = addCalendarDays(targetDate, 1, 'date');
    const endExclusiveUtc = localMidnightToUtc(
      nextLocalDate,
      this.appTimezone,
      'date',
    );

    const jobs = await this.prisma.job.findMany({
      where: {
        archivedAt: null,
        scheduledStartAt: {
          gte: startUtc,
          lt: endExclusiveUtc,
        },
      },
      orderBy: [{ scheduledStartAt: 'asc' }, { id: 'asc' }],
      include: JOB_RESPONSE_INCLUDE,
    });

    const mappedJobs = jobs.map((job) => mapJobToResponseDto(job));

    const headers = [
      'Job ID',
      'Job Reference',
      'Customer',
      'Site Address',
      `Scheduled Start (${this.appTimezone})`,
      'Estimated Duration (minutes)',
      'Priority',
      'Status',
      'Assigned Technicians',
      'Work Description',
    ] as const;

    const rows = mappedJobs.map((job) => {
      const jobReference = `#${job.id.slice(0, 8).toUpperCase()}`;
      const scheduledLocal = formatDateTimeInTimezoneForCsv(
        new Date(job.scheduledStartAt),
        this.appTimezone,
      );
      const techniciansLabel = job.assignedTechnicians
        .map((tech) => tech.name)
        .join(', ');

      return [
        job.id,
        jobReference,
        sanitizeCsvTextCell(job.customerName),
        sanitizeCsvTextCell(job.siteAddress),
        scheduledLocal,
        job.estimatedDurationMinutes,
        job.priority,
        job.status,
        sanitizeCsvTextCell(techniciansLabel),
        sanitizeCsvTextCell(job.description),
      ];
    });

    const csv = serializeCsvDocument(headers, rows);

    return {
      date: targetDate,
      filename: `dispatch-${targetDate}.csv`,
      csv,
    };
  }
}
