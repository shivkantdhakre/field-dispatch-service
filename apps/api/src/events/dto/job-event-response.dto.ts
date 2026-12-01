import { JobEventType, JobStatus } from '@prisma/client';

export interface JobEventActorDto {
  id: string;
  name: string;
}

export interface JobEventResponseDto {
  id: string;
  jobId: string;
  eventSequence: number;
  eventType: JobEventType;
  previousStatus: JobStatus | null;
  newStatus: JobStatus | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  actor: JobEventActorDto;
}

export interface PaginatedJobEventsResponseDto {
  data: JobEventResponseDto[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}
