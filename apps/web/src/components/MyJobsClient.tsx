'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { formatScheduledWindow } from '@/lib/datetime';
import type { PaginatedJobsResponse } from '@/lib/types';
import { PriorityBadge, StatusBadge, shortJobRef } from './JobBadges';

interface MyJobsClientProps {
  currentUserId: string;
  businessTimezone: string;
}

const DEFAULT_PAGE_SIZE = 10;

export function MyJobsClient({
  currentUserId,
  businessTimezone,
}: MyJobsClientProps) {
  const [page, setPage] = useState(1);
  const [jobsData, setJobsData] = useState<PaginatedJobsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadMyJobs = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(DEFAULT_PAGE_SIZE),
      });

      const response = await fetch(`/api/my-jobs?${params.toString()}`, {
        cache: 'no-store',
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          message?: string;
        } | null;
        throw new Error(body?.message || 'Failed to load your assigned jobs');
      }

      const data = (await response.json()) as PaginatedJobsResponse;
      setJobsData(data);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Unable to load assigned jobs',
      );
    } finally {
      setIsLoading(false);
    }
  }, [page]);

  useEffect(() => {
    void loadMyJobs();
  }, [loadMyJobs]);

  const total = jobsData?.meta.total ?? 0;
  const totalPages = jobsData?.meta.totalPages ?? 0;
  const jobs = jobsData?.data ?? [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          My Jobs
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Active, non-archived service jobs assigned to your account. Open a job
          to update status, record parts, add notes, and review its timeline.
        </p>
      </div>

      {isLoading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Loading assigned jobs...
        </div>
      ) : errorMessage ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
          <p className="font-medium">{errorMessage}</p>
          <button
            type="button"
            onClick={() => void loadMyJobs()}
            className="mt-3 rounded-md border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
          >
            Retry
          </button>
        </div>
      ) : jobs.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <p className="text-base font-semibold text-slate-800">
            No assigned jobs
          </p>
          <p className="mt-1 text-sm text-slate-500">
            You do not have any active jobs assigned right now.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Ref</th>
                  <th className="px-4 py-3">Customer & Site</th>
                  <th className="px-4 py-3">Scheduled ({businessTimezone})</th>
                  <th className="px-4 py-3">Duration</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Assigned Technicians</th>
                  <th className="px-4 py-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {jobs.map((job) => (
                  <tr key={job.id} className="hover:bg-slate-50">
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-medium text-slate-600">
                      <span title={job.id}>{shortJobRef(job.id)}</span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">
                        {job.customerName}
                      </div>
                      <div className="max-w-xs truncate text-xs text-slate-500">
                        {job.siteAddress}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                      {formatScheduledWindow(
                        job.scheduledStartAt,
                        job.estimatedDurationMinutes,
                        businessTimezone,
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                      {job.estimatedDurationMinutes} min
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <PriorityBadge priority={job.priority} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <StatusBadge status={job.status} />
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      <div className="flex flex-wrap gap-1.5">
                        {job.assignedTechnicians.map((tech) => (
                          <span
                            key={tech.assignmentId || tech.id}
                            className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${
                              tech.id === currentUserId
                                ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {tech.name}
                            {tech.id === currentUserId ? ' (You)' : ''}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <Link
                        href={`/jobs/${job.id}`}
                        className="rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
            <div>
              Total assigned: <span className="font-semibold">{total}</span>
              {totalPages > 0 ? (
                <span className="ml-2">
                  (Page {page} of {totalPages})
                </span>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1 || isLoading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={totalPages === 0 || page >= totalPages || isLoading}
                onClick={() => setPage((p) => p + 1)}
                className="rounded border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
