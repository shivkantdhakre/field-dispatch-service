import { JobPriority, JobStatus } from '@prisma/client';

export interface LateAlertTechnicianDto {
  id: string;
  name: string;
}

export interface LateAlertDismissalActorDto {
  id: string;
  name: string;
}

export interface LateAlertItemDto {
  jobId: string;
  jobReference: string;
  customerName: string;
  siteAddress: string;
  scheduledStartAt: string;
  scheduledEndAt: string;
  estimatedDurationMinutes: number;
  status: JobStatus;
  priority: JobPriority;
  scheduleVersion: number;
  overdueMinutes: number;
  overdueSeconds: number;
  assignedTechnicians: LateAlertTechnicianDto[];
  isDismissed: boolean;
  dismissedAt: string | null;
  dismissedBy: LateAlertDismissalActorDto | null;
}

export interface PaginatedLateAlertsResponseDto {
  data: LateAlertItemDto[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface DismissLateAlertResponseDto {
  id: string;
  jobId: string;
  scheduleVersion: number;
  dismissedAt: string;
  dismissedBy: LateAlertDismissalActorDto;
  alreadyDismissed: boolean;
}
