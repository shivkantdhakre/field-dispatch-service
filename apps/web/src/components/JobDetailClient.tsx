'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  formatDateTimeInBusinessTz,
  formatScheduledWindow,
} from '@/lib/datetime';
import type {
  ApiErrorBody,
  JobRecord,
  PaginatedPartUsagesResponse,
  PartUsageRecord,
  UserRole,
} from '@/lib/types';
import { AssignmentModal } from './AssignmentModal';
import { extractErrorMessage } from './ConflictAlert';
import { PriorityBadge, StatusBadge, shortJobRef } from './JobBadges';
import { JobDetailActions } from './JobDetailActions';
import { JobLifecyclePanel } from './JobLifecyclePanel';
import { JobNotesPanel } from './JobNotesPanel';
import { JobPartsPanel } from './JobPartsPanel';
import { JobTimelinePanel } from './JobTimelinePanel';

export function JobDetailClient({
  initialJob,
  role,
  currentUserId,
  businessTimezone,
}: {
  initialJob: JobRecord;
  role: UserRole;
  currentUserId: string;
  businessTimezone: string;
}) {
  const router = useRouter();
  const [job, setJob] = useState<JobRecord>(initialJob);
  const [showAssignmentModal, setShowAssignmentModal] = useState(false);

  const [parts, setParts] = useState<PartUsageRecord[]>([]);
  const [partsTotal, setPartsTotal] = useState(0);
  const [isLoadingParts, setIsLoadingParts] = useState(true);
  const [partsError, setPartsError] = useState<string | null>(null);
  const [timelineRefreshTrigger, setTimelineRefreshTrigger] = useState(0);

  const isDispatcher = role === 'DISPATCHER';
  const isArchived = job.archivedAt !== null;
  const canManageAssignments =
    isDispatcher && !isArchived && job.status !== 'COMPLETED';

  const loadParts = useCallback(async () => {
    setIsLoadingParts(true);
    setPartsError(null);
    try {
      const response = await fetch(
        `/api/jobs/${job.id}/parts?page=1&pageSize=100`,
        { cache: 'no-store' },
      );
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as ApiErrorBody | null;
        throw new Error(
          extractErrorMessage(body, 'Failed to load recorded parts.'),
        );
      }
      const payload = (await response.json()) as PaginatedPartUsagesResponse;
      setParts(payload.data);
      setPartsTotal(payload.meta.total);
    } catch (error) {
      setPartsError(
        error instanceof Error
          ? error.message
          : 'Unable to load recorded parts.',
      );
    } finally {
      setIsLoadingParts(false);
    }
  }, [job.id]);

  useEffect(() => {
    void loadParts();
  }, [loadParts]);

  function handleJobUpdated(updated: JobRecord) {
    setJob(updated);
    setTimelineRefreshTrigger((prev) => prev + 1);
    router.refresh();
  }

  async function handleRefreshJob() {
    const response = await fetch(`/api/jobs/${job.id}`, { cache: 'no-store' });
    if (response.ok) {
      const fresh = (await response.json()) as JobRecord;
      setJob(fresh);
    }
    await loadParts();
    setTimelineRefreshTrigger((prev) => prev + 1);
    router.refresh();
  }

  function handlePartRecorded(createdPart: PartUsageRecord) {
    setParts((prev) => {
      if (prev.some((p) => p.id === createdPart.id)) {
        return prev;
      }
      return [...prev, createdPart];
    });
    setPartsTotal((prev) => prev + 1);
    setTimelineRefreshTrigger((prev) => prev + 1);
  }

  function handleNoteAdded() {
    setTimelineRefreshTrigger((prev) => prev + 1);
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-semibold text-slate-500">
              {shortJobRef(job.id)}
            </span>
            <PriorityBadge priority={job.priority} />
            <StatusBadge status={job.status} />
            {isArchived ? (
              <span className="rounded-md border border-slate-300 bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-800">
                Archived
              </span>
            ) : null}
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
            {job.customerName}
          </h1>
          <p className="mt-1 text-sm text-slate-600">{job.siteAddress}</p>
        </div>

        <JobDetailActions
          job={job}
          role={role}
          onJobUpdated={handleJobUpdated}
        />
      </div>

      <JobLifecyclePanel
        job={job}
        role={role}
        currentUserId={currentUserId}
        businessTimezone={businessTimezone}
        partsCount={partsTotal}
        onJobUpdated={handleJobUpdated}
        onRefreshRequested={handleRefreshJob}
      />

      <div className="grid gap-6 md:grid-cols-3">
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm md:col-span-2">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
            Work Details
          </h2>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
            {job.description}
          </p>

          <div className="grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
            <div>
              <p className="text-xs font-medium text-slate-500">
                Scheduled Window ({businessTimezone})
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {formatScheduledWindow(
                  job.scheduledStartAt,
                  job.estimatedDurationMinutes,
                  businessTimezone,
                )}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">
                Estimated Duration
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {job.estimatedDurationMinutes} minutes
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
              Metadata & Assignments
            </h2>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-500">
                Assigned Technicians ({job.assignedTechnicians.length})
              </p>
              {canManageAssignments ? (
                <button
                  type="button"
                  onClick={() => setShowAssignmentModal(true)}
                  className="rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-800 hover:bg-sky-100"
                >
                  Manage
                </button>
              ) : null}
            </div>

            {job.assignedTechnicians.length > 0 ? (
              <ul className="space-y-2 text-sm text-slate-800">
                {job.assignedTechnicians.map((tech) => (
                  <li
                    key={tech.assignmentId || tech.id}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-900">
                        {tech.name}
                        {tech.id === currentUserId ? (
                          <span className="ml-1.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-800">
                            You
                          </span>
                        ) : null}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Assigned{' '}
                      {formatDateTimeInBusinessTz(
                        tech.assignedAt,
                        businessTimezone,
                      )}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">No technicians assigned</p>
            )}
          </div>

          <div className="space-y-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
            <div>
              <span className="font-medium text-slate-500">Created by:</span>{' '}
              {job.createdBy.name}
            </div>
            <div>
              <span className="font-medium text-slate-500">
                Schedule version:
              </span>{' '}
              v{job.scheduleVersion}
            </div>
            <div>
              <span className="font-medium text-slate-500">Created:</span>{' '}
              {formatDateTimeInBusinessTz(job.createdAt, businessTimezone)}
            </div>
            <div>
              <span className="font-medium text-slate-500">Updated:</span>{' '}
              {formatDateTimeInBusinessTz(job.updatedAt, businessTimezone)}
            </div>
            {job.archivedAt ? (
              <div>
                <span className="font-medium text-slate-500">Archived:</span>{' '}
                {formatDateTimeInBusinessTz(job.archivedAt, businessTimezone)}
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <JobPartsPanel
        job={job}
        role={role}
        currentUserId={currentUserId}
        businessTimezone={businessTimezone}
        parts={parts}
        partsTotal={partsTotal}
        isLoading={isLoadingParts}
        errorMessage={partsError}
        onRetry={() => void loadParts()}
        onPartRecorded={handlePartRecorded}
      />

      <JobNotesPanel
        job={job}
        role={role}
        currentUserId={currentUserId}
        businessTimezone={businessTimezone}
        refreshTrigger={timelineRefreshTrigger}
        onNoteAdded={handleNoteAdded}
      />

      <JobTimelinePanel
        jobId={job.id}
        businessTimezone={businessTimezone}
        refreshTrigger={timelineRefreshTrigger}
      />

      <div>
        <Link
          href={isDispatcher ? '/jobs' : '/my-jobs'}
          className="text-sm font-medium text-sky-700 hover:text-sky-900"
        >
          ← {isDispatcher ? 'Back to jobs' : 'Back to My Jobs'}
        </Link>
      </div>

      {showAssignmentModal && canManageAssignments ? (
        <AssignmentModal
          job={job}
          businessTimezone={businessTimezone}
          onClose={() => setShowAssignmentModal(false)}
          onJobUpdated={handleJobUpdated}
        />
      ) : null}
    </div>
  );
}
