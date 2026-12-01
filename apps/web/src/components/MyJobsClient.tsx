'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { RefreshCw } from 'lucide-react';
import { NoJobsIllustration } from '@/components/illustrations/DispatchVisuals';
import {
  PriorityBadge,
  StatusBadge,
  shortJobRef,
} from '@/components/JobBadges';
import { Button } from '@/components/ui/Button';
import { formatDateTimeInBusinessTz } from '@/lib/datetime';
import type { PaginatedJobsResponse } from '@/lib/types';

const DEFAULT_PAGE_SIZE = 10;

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

  const loadMyJobs = useCallback(async (targetPage: number) => {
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
        | { message?: string }
        | null;

      if (!response.ok) {
        const msg =
          payload && 'message' in payload && typeof payload.message === 'string'
            ? payload.message
            : 'Unable to load assigned jobs.';
        setErrorMessage(msg);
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
    void loadMyJobs(page);
  }, [loadMyJobs, page]);

  const jobs = data?.data ?? [];
  const total = data?.meta.total ?? 0;
  const totalPages = data?.meta.totalPages ?? 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">
            My Jobs
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            Active service visits assigned to your schedule. Open a job to
            update status, record parts, and add field notes.
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          disabled={isLoading}
          onClick={() => void loadMyJobs(page)}
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>Refresh</span>
        </Button>
      </div>

      {isLoading && !data ? (
        <div className="fsd-surface space-y-3 p-6 animate-pulse">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-16 rounded-lg bg-[#F1F5F9]" />
          ))}
        </div>
      ) : errorMessage ? (
        <div
          role="alert"
          className="fsd-surface border-[#FECACA] bg-[#FEF2F2] p-6 text-sm text-[#B91C1C]"
        >
          <p className="font-semibold">{errorMessage}</p>
          <Button
            variant="dangerOutline"
            size="sm"
            onClick={() => void loadMyJobs(page)}
            className="mt-3 bg-white"
          >
            Retry
          </Button>
        </div>
      ) : jobs.length === 0 ? (
        <div className="fsd-surface flex flex-col items-center p-10 text-center">
          <NoJobsIllustration />
          <p className="mt-4 text-base font-bold text-[#0F172A]">
            No assigned jobs
          </p>
          <p className="mt-1 text-sm text-[#475569]">
            You do not have any active jobs assigned right now.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="xl:overflow-hidden xl:rounded-2xl xl:border xl:border-[#DCE2EA] xl:bg-white">
            <div className="xl:overflow-x-auto">
              <table className="block w-full text-sm xl:table xl:divide-y xl:divide-[#E2E8F0]">
                <thead className="hidden bg-[#F8FAFC] text-left text-[11px] font-bold uppercase tracking-wider text-[#475569] xl:table-header-group">
                  <tr>
                    <th className="px-4 py-3">Customer & Ref</th>
                    <th className="px-4 py-3">Scheduled ({businessTimezone})</th>
                    <th className="px-4 py-3">Priority</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Assigned Crew</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="block space-y-3 xl:table-row-group xl:space-y-0 xl:divide-y xl:divide-[#E2E8F0]">
                  {jobs.map((job) => (
                    <tr
                      key={job.id}
                      className="block rounded-2xl border border-[#DCE2EA] bg-white p-4 transition-colors xl:table-row xl:rounded-none xl:border-0 xl:p-0 xl:hover:bg-[#F8FAFC]"
                    >
                      <td className="block xl:max-w-[260px] xl:table-cell xl:px-4 xl:py-3 xl:align-top">
                        <span
                          title={job.id}
                          className="font-mono text-[11px] font-semibold text-[#64748B]"
                        >
                          {shortJobRef(job.id)}
                        </span>
                        <div className="mt-0.5 font-semibold text-[#0F172A]">
                          {job.customerName}
                        </div>
                        <div
                          title={job.siteAddress}
                          className="text-xs text-[#64748B] xl:truncate"
                        >
                          {job.siteAddress}
                        </div>
                      </td>

                      <td className="mt-2 block whitespace-nowrap xl:mt-0 xl:table-cell xl:px-4 xl:py-3 xl:align-top">
                        <div className="tabular-nums text-xs font-semibold text-[#0F172A]">
                          {formatDateTimeInBusinessTz(
                            job.scheduledStartAt,
                            businessTimezone,
                          )}
                        </div>
                        <div className="tabular-nums mt-0.5 font-mono text-[11px] text-[#64748B]">
                          {job.estimatedDurationMinutes} min
                        </div>
                      </td>

                      <td className="mt-2 inline-block whitespace-nowrap pr-2 align-middle xl:mt-0 xl:table-cell xl:px-4 xl:py-3">
                        <PriorityBadge priority={job.priority} />
                      </td>

                      <td className="mt-2 inline-block whitespace-nowrap align-middle xl:mt-0 xl:table-cell xl:px-4 xl:py-3">
                        <StatusBadge status={job.status} />
                      </td>

                      <td className="mt-2.5 block align-middle xl:mt-0 xl:table-cell xl:px-4 xl:py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {job.assignedTechnicians.map((tech) => {
                            const isSelf = tech.id === currentUserId;
                            return (
                              <span
                                key={tech.assignmentId || tech.id}
                                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${
                                  isSelf
                                    ? 'border-[#99F6E4] bg-[#F0FDFA] text-[#0F766E]'
                                    : 'border-[#DCE2EA] bg-[#F8FAFC] text-[#0F172A]'
                                }`}
                              >
                                {tech.name}
                                {isSelf ? ' (You)' : ''}
                              </span>
                            );
                          })}
                        </div>
                      </td>

                      <td className="mt-3 block border-t border-[#E2E8F0] pt-3 align-middle xl:mt-0 xl:table-cell xl:border-0 xl:px-4 xl:py-3 xl:text-right">
                        <Link
                          href={`/jobs/${job.id}`}
                          className="inline-flex h-8 items-center justify-center rounded-lg border border-[#DCE2EA] bg-white px-3 text-xs font-semibold text-[#0F172A] hover:border-[#B8C4D4] hover:bg-[#F8FAFC]"
                        >
                          View
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="fsd-surface flex flex-col gap-2 bg-[#F8FAFC] px-4 py-3 text-xs text-[#475569] sm:flex-row sm:items-center sm:justify-between">
            <div className="tabular-nums">
              Total assigned:{' '}
              <span className="font-semibold text-[#0F172A]">{total}</span>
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
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={totalPages === 0 || page >= totalPages || isLoading}
                onClick={() => setPage((p) => p + 1)}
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
