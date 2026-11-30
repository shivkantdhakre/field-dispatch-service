'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { formatDateTimeInBusinessTz } from '@/lib/datetime';
import type { JobRecord, PaginatedJobsResponse, UserRole } from '@/lib/types';
import { PriorityBadge, StatusBadge, shortJobRef } from './JobBadges';
import { AssignmentModal } from './AssignmentModal';

interface JobsListClientProps {
  role: UserRole;
  businessTimezone: string;
}

const DEFAULT_PAGE_SIZE = 10;

export function JobsListClient({
  role,
  businessTimezone,
}: JobsListClientProps) {
  const isDispatcher = role === 'DISPATCHER';
  const [page, setPage] = useState(1);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [jobsData, setJobsData] = useState<PaginatedJobsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busyJobId, setBusyJobId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [managingJob, setManagingJob] = useState<JobRecord | null>(null);

  const loadJobs = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(DEFAULT_PAGE_SIZE),
      });
      if (isDispatcher && includeArchived) {
        params.set('includeArchived', 'true');
      }

      const response = await fetch(`/api/jobs?${params.toString()}`, {
        cache: 'no-store',
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          message?: string;
        } | null;
        throw new Error(body?.message || 'Failed to load jobs');
      }

      const data = (await response.json()) as PaginatedJobsResponse;
      setJobsData(data);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Unable to load jobs',
      );
    } finally {
      setIsLoading(false);
    }
  }, [page, isDispatcher, includeArchived]);

  useEffect(() => {
    void loadJobs();
  }, [loadJobs]);

  async function handleArchiveToggle(job: JobRecord, action: 'archive' | 'restore') {
    setActionError(null);
    setBusyJobId(job.id);

    try {
      const response = await fetch(`/api/jobs/${job.id}/${action}`, {
        method: 'POST',
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          message?: string;
        } | null;
        throw new Error(body?.message || `Failed to ${action} job`);
      }

      await loadJobs();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : `Failed to ${action} job`,
      );
    } finally {
      setBusyJobId(null);
    }
  }

  const total = jobsData?.meta.total ?? 0;
  const totalPages = jobsData?.meta.totalPages ?? 0;
  const jobs = jobsData?.data ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {isDispatcher ? 'All Jobs' : 'My Assigned Jobs'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {isDispatcher
              ? 'Server-paginated dispatch queue ordered by scheduled window.'
              : 'Jobs currently assigned to your account.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {isDispatcher ? (
            <>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={includeArchived}
                  onChange={(e) => {
                    setIncludeArchived(e.target.checked);
                    setPage(1);
                  }}
                  className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-600"
                />
                <span>Include archived</span>
              </label>
              <Link
                href="/jobs/new"
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-slate-800"
              >
                Create Job
              </Link>
            </>
          ) : null}
        </div>
      </div>

      {actionError ? (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {actionError}
        </div>
      ) : null}

      {isLoading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Loading jobs...
        </div>
      ) : errorMessage ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
          <p className="font-medium">{errorMessage}</p>
          <button
            type="button"
            onClick={() => void loadJobs()}
            className="mt-3 rounded-md border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
          >
            Retry
          </button>
        </div>
      ) : jobs.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <p className="text-base font-semibold text-slate-800">
            No jobs found
          </p>
          <p className="mt-1 text-sm text-slate-500">
            {isDispatcher
              ? includeArchived
                ? 'There are no active or archived jobs yet.'
                : 'No active jobs in the queue. Create a job or enable "Include archived".'
              : 'You do not have any jobs assigned yet.'}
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
                  <th className="px-4 py-3">Technicians</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {jobs.map((job) => {
                  const isBusy = busyJobId === job.id;
                  const isArchived = job.archivedAt !== null;
                  const canEdit = isDispatcher && !isArchived;

                  return (
                    <tr
                      key={job.id}
                      className={isArchived ? 'bg-slate-50/70' : 'hover:bg-slate-50'}
                    >
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-medium text-slate-600">
                        <span title={job.id}>{shortJobRef(job.id)}</span>
                        {isArchived ? (
                          <span className="ml-2 rounded bg-slate-200 px-1.5 py-0.5 font-sans text-[10px] font-semibold uppercase text-slate-700">
                            Archived
                          </span>
                        ) : null}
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
                        {formatDateTimeInBusinessTz(
                          job.scheduledStartAt,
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
                        {job.assignedTechnicians.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {job.assignedTechnicians.map((tech) => (
                              <span
                                key={tech.assignmentId || tech.id}
                                className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-800"
                              >
                                {tech.name}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400">Unassigned</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Link
                            href={`/jobs/${job.id}`}
                            className="rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            View
                          </Link>
                          {isDispatcher &&
                          !isArchived &&
                          job.status !== 'COMPLETED' ? (
                            <button
                              type="button"
                              onClick={() => setManagingJob(job)}
                              className="rounded border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-800 hover:bg-sky-100"
                            >
                              Assign
                            </button>
                          ) : null}
                          {canEdit ? (
                            <Link
                              href={`/jobs/${job.id}/edit`}
                              className="rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                            >
                              Edit
                            </Link>
                          ) : null}
                          {isDispatcher && !isArchived ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleArchiveToggle(job, 'archive')
                              }
                              className="rounded border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                            >
                              {isBusy ? '...' : 'Archive'}
                            </button>
                          ) : null}
                          {isDispatcher && isArchived ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleArchiveToggle(job, 'restore')
                              }
                              className="rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                            >
                              {isBusy ? '...' : 'Restore'}
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
            <div>
              Total matches: <span className="font-semibold">{total}</span>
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

      {managingJob ? (
        <AssignmentModal
          job={managingJob}
          businessTimezone={businessTimezone}
          onClose={() => setManagingJob(null)}
          onJobUpdated={(updatedJob) => {
            setManagingJob(updatedJob);
            setJobsData((prev) =>
              prev
                ? {
                    ...prev,
                    data: prev.data.map((item) =>
                      item.id === updatedJob.id ? updatedJob : item,
                    ),
                  }
                : prev,
            );
          }}
        />
      ) : null}
    </div>
  );
}
