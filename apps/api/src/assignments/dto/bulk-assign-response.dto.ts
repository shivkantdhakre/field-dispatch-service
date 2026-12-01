import type { ScheduleConflictDetail } from '../../scheduling/scheduling.service';

export type BulkAssignErrorCode =
  | 'JOB_NOT_FOUND'
  | 'JOB_ARCHIVED'
  | 'JOB_COMPLETED'
  | 'ALREADY_ASSIGNED'
  | 'SCHEDULE_CONFLICT'
  | 'TECHNICIAN_NOT_FOUND'
  | 'INVALID_TECHNICIAN_ROLE'
  | 'TECHNICIAN_INACTIVE'
  | 'ASSIGNMENT_REJECTED';

export interface BulkAssignJobResultDto {
  jobId: string;
  success: boolean;
  code?: BulkAssignErrorCode;
  message: string;
  conflict?: ScheduleConflictDetail;
}

export interface BulkAssignResponseDto {
  summary: {
    total: number;
    succeeded: number;
    failed: number;
  };
  results: BulkAssignJobResultDto[];
}
