export interface PartUsageResponseDto {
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

export interface PaginatedPartUsagesResponseDto {
  data: PartUsageResponseDto[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}
