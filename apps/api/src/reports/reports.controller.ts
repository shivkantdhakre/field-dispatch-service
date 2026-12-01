import { Controller, Get, HttpStatus, Query, Res } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import type { Response } from 'express';
import { Roles } from '../auth/decorators/roles.decorator';
import { DailyDispatchReportQueryDto } from './dto/daily-dispatch-report-query.dto';
import { ReportsService } from './reports.service';

@Controller('reports')
@Roles(UserRole.DISPATCHER)
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('daily-dispatch.csv')
  async downloadDailyDispatchCsv(
    @Query() query: DailyDispatchReportQueryDto,
    @Res() res: Response,
  ): Promise<void> {
    const { filename, csv } =
      await this.reportsService.generateDailyDispatchCsv(query);

    res
      .status(HttpStatus.OK)
      .set({
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      })
      .send(Buffer.from(csv, 'utf8'));
  }
}
