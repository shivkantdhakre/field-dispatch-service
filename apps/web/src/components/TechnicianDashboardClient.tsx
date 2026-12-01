'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { formatScheduledWindow } from '@/lib/datetime';
import type { PaginatedJobsResponse } from '@/lib/types';
import { PriorityBadge, StatusBadge, shortJobRef } from './JobBadges';

interface TechnicianDashboardClientProps {
  userName: string;
  businessTimezone: string;
}

export function TechnicianDashboardClient({
  userName,
  businessTimezone,
}: TechnicianDashboardClientProps) {
  const [jobsData, setJobsData] = useState<PaginatedJobsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadMyAssignedJobs = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const response = await fetch('/api/my-jobs?page=1&pageSize=5', {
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
        error instanceof Error
          ? error.message
          : 'Unable to load your assigned jobs',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMyAssignedJobs();
  }, [loadMyAssignedJobs]);

  const totalAssigned = jobsData?.meta.total ?? 0;
  const jobs = jobsData?.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Field Workspace
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Signed in as <span className="font-medium">{userName}</span> · Your
            assigned active service schedule ({businessTimezone}).
          </p>
        </div>
        <Link
          href="/my-jobs"
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
        >
          View My Jobs
        </Link>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">
            My Active Assigned Jobs
          </h2>
          {!isLoading && !errorMessage ? (
            <span className="rounded-md bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">
              {totalAssigned} active assigned
            </span>
          ) : null}
        </div>

        {isLoading ? (
          <p className="mt-4 text-sm text-slate-500">
            Loading your assigned jobs...
          </p>
        ) : errorMessage ? (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
          >
            <p className="font-medium">{errorMessage}</p>
            <button
              type="button"
              onClick={() => void loadMyAssignedJobs()}
              className="mt-2 rounded border border-rose-300 bg-white px-3 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-100"
            >
              Retry
            </button>
          </div>
        ) : jobs.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">
            You do not have any active jobs assigned right now.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100">
            {jobs.map((job) => (
              <li
                key={job.id}
                className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-500">
                      {shortJobRef(job.id)}
                    </span>
                    <PriorityBadge priority={job.priority} />
                    <StatusBadge status={job.status} />
                  </div>
                  <p className="font-medium text-slate-900">
                    {job.customerName}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {job.siteAddress} ·{' '}
                    {formatScheduledWindow(
                      job.scheduledStartAt,
                      job.estimatedDurationMinutes,
                      businessTimezone,
                    )}
                  </p>
                </div>
                <Link
                  href={`/jobs/${job.id}`}
                  className="shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  Open Job
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
