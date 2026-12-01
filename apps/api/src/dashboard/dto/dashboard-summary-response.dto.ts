import { JobStatus } from '@prisma/client';

export interface DashboardKpisDto {
  activeJobs: number;
  unassignedJobs: number;
  inProgressJobs: number;
  completedToday: number;
  lateJobs: number;
}

export interface DashboardStatusCountDto {
  status: JobStatus;
  count: number;
}

export interface DashboardTechnicianWorkloadDto {
  id: string;
  name: string;
  activeJobCount: number;
}

export interface DashboardCompletionDayDto {
  date: string;
  count: number;
}

export interface DashboardSummaryResponseDto {
  timezone: string;
  generatedAt: string;
  todayDate: string;
  completionWindow: {
    fromDate: string;
    toDate: string;
  };
  kpis: DashboardKpisDto;
  statusBreakdown: DashboardStatusCountDto[];
  technicianWorkload: DashboardTechnicianWorkloadDto[];
  completionTrend: DashboardCompletionDayDto[];
}
