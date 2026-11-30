import { JobPriority, JobStatus } from '@prisma/client';

export interface AssignedTechnicianSummary {
  assignmentId: string;
  id: string;
  name: string;
  assignedAt: string;
}

export interface JobResponseDto {
  id: string;
  customerName: string;
  siteAddress: string;
  description: string;
  priority: JobPriority;
  scheduledStartAt: string;
  estimatedDurationMinutes: number;
  status: JobStatus;
  scheduleVersion: number;
  completionNote: string | null;
  completedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: {
    id: string;
    name: string;
  };
  assignedTechnicians: AssignedTechnicianSummary[];
}

export interface PaginatedJobsResponseDto {
  data: JobResponseDto[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}
