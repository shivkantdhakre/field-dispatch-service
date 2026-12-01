export type UserRole = 'DISPATCHER' | 'TECHNICIAN';
export type JobPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
export type JobStatus =
  | 'UNASSIGNED'
  | 'ASSIGNED'
  | 'EN_ROUTE'
  | 'ON_SITE'
  | 'COMPLETED';

export type JobEventType =
  | 'JOB_CREATED'
  | 'JOB_UPDATED'
  | 'JOB_ARCHIVED'
  | 'JOB_RESTORED'
  | 'TECHNICIAN_ASSIGNED'
  | 'TECHNICIAN_UNASSIGNED'
  | 'STATUS_CHANGED'
  | 'PART_RECORDED'
  | 'NOTE_ADDED'
  | 'JOB_COMPLETED'
  | 'SCHEDULE_CHANGED';

export interface SafeUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface AssignedTechnicianSummary {
  assignmentId: string;
  id: string;
  name: string;
  assignedAt: string;
}

export interface ActiveTechnicianSummary {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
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

export interface ApiErrorBody {
  statusCode?: number;
  error?: string;
  code?: string;
  message?: string | string[];
  conflict?: ScheduleConflictDetail;
  conflicts?: ScheduleConflictDetail[];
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

export interface PartUsageRecord {
  id: string;
  jobId: string;
  partName: string;
  quantity: string;
  createdAt: string;
  recordedBy: {
    id: string;
    name: string;
  };
}

export interface PaginatedPartUsagesResponse {
  data: PartUsageRecord[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface JobEventRecord {
  id: string;
  jobId: string;
  eventSequence: number;
  eventType: JobEventType;
  previousStatus: JobStatus | null;
  newStatus: JobStatus | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  actor: {
    id: string;
    name: string;
  };
}

export interface PaginatedJobEventsResponse {
  data: JobEventRecord[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export type JobSortField =
  | 'scheduledStartAt'
  | 'customerName'
  | 'createdAt'
  | 'updatedAt';

export type SortOrder = 'asc' | 'desc';

export interface DashboardKpis {
  activeJobs: number;
  unassignedJobs: number;
  inProgressJobs: number;
  completedToday: number;
  lateJobs: number;
}

export interface DashboardStatusCount {
  status: JobStatus;
  count: number;
}

export interface DashboardTechnicianWorkload {
  id: string;
  name: string;
  activeJobCount: number;
}

export interface DashboardCompletionDay {
  date: string;
  count: number;
}

export interface DashboardSummaryResponse {
  timezone: string;
  generatedAt: string;
  todayDate: string;
  completionWindow: {
    fromDate: string;
    toDate: string;
  };
  kpis: DashboardKpis;
  statusBreakdown: DashboardStatusCount[];
  technicianWorkload: DashboardTechnicianWorkload[];
  completionTrend: DashboardCompletionDay[];
}

export interface BulkAssignJobResult {
  jobId: string;
  success: boolean;
  code?: string;
  message: string;
  conflict?: ScheduleConflictDetail;
}

export interface BulkAssignResponse {
  summary: {
    total: number;
    succeeded: number;
    failed: number;
  };
  results: BulkAssignJobResult[];
}

export interface LateAlertTechnician {
  id: string;
  name: string;
}

export interface LateAlertItem {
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
  assignedTechnicians: LateAlertTechnician[];
  isDismissed: boolean;
  dismissedAt: string | null;
  dismissedBy: { id: string; name: string } | null;
}

export interface PaginatedLateAlertsResponse {
  data: LateAlertItem[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface DismissLateAlertResponse {
  id: string;
  jobId: string;
  scheduleVersion: number;
  dismissedAt: string;
  dismissedBy: {
    id: string;
    name: string;
  };
  alreadyDismissed: boolean;
}
