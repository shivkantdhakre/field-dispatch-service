export type UserRole = 'DISPATCHER' | 'TECHNICIAN';
export type JobPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
export type JobStatus =
  | 'UNASSIGNED'
  | 'ASSIGNED'
  | 'EN_ROUTE'
  | 'ON_SITE'
  | 'COMPLETED';

export interface SafeUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface AssignedTechnicianSummary {
  id: string;
  name: string;
  assignedAt: string;
}

export interface JobRecord {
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

export interface PaginatedJobsResponse {
  data: JobRecord[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}
