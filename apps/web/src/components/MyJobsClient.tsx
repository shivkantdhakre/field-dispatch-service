'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { NoJobsIllustration } from '@/components/illustrations/DispatchVisuals';
import {
  PriorityBadge,
  StatusBadge,
  shortJobRef,
} from '@/components/JobBadges';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { formatScheduledWindow } from '@/lib/datetime';
import { getUserInitials } from '@/lib/format';
import { getTechnicianProfileVisual } from '@/lib/technician-avatars';
import type { PaginatedJobsResponse } from '@/lib/types';
import { cn } from '@/lib/utils';

const DEFAULT_PAGE_SIZE = 15;

export function MyJobsClient({
  currentUserId,
  businessTimezone,
}: {
  currentUserId: string;
  businessTimezone: string;
}) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PaginatedJobsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fetchMyJobs = useCallback(async (targetPage: number) => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const response = await fetch(
        `/api/my-jobs?page=${targetPage}&pageSize=${DEFAULT_PAGE_SIZE}`,
        {
          method: 'GET',
          cache: 'no-store',
        },
      );
      const payload = (await response.json().catch(() => null)) as
        | PaginatedJobsResponse
        | { message?: string | string[] }
        | null;

      if (!response.ok) {
        const msg =
          payload && 'message' in payload
            ? Array.isArray(payload.message)
              ? payload.message.join(', ')
              : payload.message
            : null;
        setErrorMessage(msg || 'Unable to load your assigned jobs.');
        return;
      }

      setData(payload as PaginatedJobsResponse);
    } catch {
      setErrorMessage('Network error while loading your assigned jobs.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchMyJobs(page);
  }, [fetchMyJobs, page]);

  const jobs = data?.data ?? [];
  const total = data?.meta.total ?? 0;
  const totalPages = data?.meta.totalPages ?? 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#0B1D3A]">
            My Jobs
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            Active service visits assigned to your schedule. Open a job to
            update status, record parts, and add field notes.
          </p>
        </div>

        <Button
          variant="outline"
          size="md"
          onClick={() => void fetchMyJobs(page)}
          disabled={isLoading}
          className="shrink-0"
        >
          <RefreshCw
            className={cn('h-3.5 w-3.5', isLoading && 'animate-spin')}
            aria-hidden="true"
          />
          <span>Refresh</span>
        </Button>
      </div>

      {isLoading ? (
        <div className="fsd-surface space-y-3 p-6" aria-busy="true">
          {[1, 2, 3].map((item) => (
            <Skeleton key={item} className="h-14 w-full rounded-lg" />
          ))}
        </div>
      ) : errorMessage ? (
        <Alert variant="destructive" className="p-5 pl-11">
          <AlertTriangle className="h-4 w-4 text-[#B91C1C]" aria-hidden="true" />
          <AlertDescription className="mt-0 flex flex-col gap-3">
            <span className="font-semibold">{errorMessage}</span>
            <div>
              <Button
                variant="dangerOutline"
                size="sm"
                onClick={() => void fetchMyJobs(page)}
                className="bg-white"
              >
                Retry
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      ) : jobs.length === 0 ? (
        <div className="fsd-surface flex flex-col items-center px-6 py-12 text-center">
          <NoJobsIllustration />
          <p className="mt-4 font-display text-lg font-extrabold text-[#0B1D3A]">
            No assigned jobs
          </p>
          <p className="mt-1 text-sm text-[#475569]">
            You do not have any active jobs assigned right now.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="xl:overflow-hidden xl:rounded-2xl xl:border xl:border-[#DCE6F5] xl:bg-white">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="hidden border-b border-[#DCE6F5] bg-[#F5F8FD] text-xs font-semibold text-[#475569] xl:table-header-group">
                <tr>
                  <th className="px-4 py-3">Customer &amp; Ref</th>
                  <th className="px-4 py-3">
                    Scheduled ({businessTimezone})
                  </th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Assigned Crew</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>

              <tbody className="block space-y-3 xl:table-row-group xl:divide-y xl:divide-[#E8EFFA] xl:space-y-0">
                {jobs.map((job) => (
                  <tr
                    key={job.id}
                    className="block rounded-2xl border border-[#DCE6F5] bg-white p-4 transition-colors xl:table-row xl:rounded-none xl:border-0 xl:p-0 xl:hover:bg-[#F5F8FD]/80"
                  >
                    <td className="block xl:table-cell xl:max-w-[290px] xl:px-4 xl:py-3.5 xl:align-top">
                      <div className="font-mono text-xs font-semibold text-[#64748B]">
                        {shortJobRef(job.id)}
                      </div>
                      <div
                        className="overflow-wrap-anywhere mt-0.5 font-semibold text-[#0B1D3A]"
                        title={job.customerName}
                      >
                        {job.customerName}
                      </div>
                      <div
                        className="overflow-wrap-anywhere text-xs text-[#64748B]"
                        title={job.siteAddress}
                      >
                        {job.siteAddress}
                      </div>
                    </td>

                    <td className="mt-2.5 block xl:mt-0 xl:table-cell xl:px-4 xl:py-3.5 xl:align-top">
                      <div className="tabular-nums font-medium text-[#0B1D3A]">
                        {formatScheduledWindow(
                          job.scheduledStartAt,
                          job.estimatedDurationMinutes,
                          businessTimezone,
                        )}
                      </div>
                      <div className="tabular-nums font-mono text-xs text-[#64748B]">
                        {job.estimatedDurationMinutes} min
                      </div>
                    </td>

                    <td className="mt-2.5 inline-block pr-2 xl:mt-0 xl:table-cell xl:px-4 xl:py-3.5 xl:align-top">
                      <PriorityBadge priority={job.priority} />
                    </td>

                    <td className="mt-2.5 inline-block xl:mt-0 xl:table-cell xl:px-4 xl:py-3.5 xl:align-top">
                      <StatusBadge status={job.status} />
                    </td>

                    <td className="mt-2.5 block xl:mt-0 xl:table-cell xl:px-4 xl:py-3.5 xl:align-top">
                      <div className="flex flex-wrap gap-1.5">
                        {job.assignedTechnicians.map((tech) => {
                          const isSelf = tech.id === currentUserId;
                          const visual = getTechnicianProfileVisual(tech.name);
                          return (
                            <span
                              key={tech.id}
                              className={cn(
                                'inline-flex items-center gap-1.5 rounded-full border py-0.5 pl-1 pr-2.5 text-xs font-medium',
                                isSelf
                                  ? 'border-[#BAE6FD] bg-[#E0F2FE] text-[#123D8B]'
                                  : 'border-[#DCE6F5] bg-[#F5F8FD] text-[#0B1D3A]',
                              )}
                            >
                              <Avatar className="h-5 w-5 border-[#BAE6FD]">
                                {visual ? (
                                  <AvatarImage
                                    src={visual.avatarUrl}
                                    alt={tech.name}
                                  />
                                ) : null}
                                <AvatarFallback className="text-[11px]">
                                  {getUserInitials(tech.name)}
                                </AvatarFallback>
                              </Avatar>
                              <span>
                                {tech.name}
                                {isSelf ? ' (You)' : ''}
                              </span>
                            </span>
                          );
                        })}
                      </div>
                    </td>

                    <td className="mt-3 block border-t border-[#E8EFFA] pt-3 xl:mt-0 xl:table-cell xl:border-0 xl:px-4 xl:py-3.5 xl:pt-3.5 xl:text-right xl:align-top">
                      <Button asChild variant="outline" size="xs">
                        <Link href={`/jobs/${job.id}`}>View</Link>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="fsd-surface flex flex-col gap-2 bg-[#F5F8FD] px-4 py-3 text-xs text-[#475569] sm:flex-row sm:items-center sm:justify-between">
            <div className="tabular-nums">
              Total assigned:{' '}
              <span className="font-semibold text-[#0B1D3A]">{total}</span>
              {totalPages > 0 ? (
                <span className="ml-2">
                  (Page {page} of {totalPages})
                </span>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1 || isLoading}
                onClick={() => setPage((prev) => Math.max(1, prev - 1))}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={totalPages === 0 || page >= totalPages || isLoading}
                onClick={() => setPage((prev) => prev + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
