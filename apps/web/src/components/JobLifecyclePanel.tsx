'use client';

import { useState } from 'react';
import { formatDateTimeInBusinessTz } from '@/lib/datetime';
import type { ApiErrorBody, JobRecord, JobStatus, UserRole } from '@/lib/types';
import { extractErrorMessage } from './ConflictAlert';
import { StatusBadge } from './JobBadges';

const LIFECYCLE_STEPS: Array<{ status: JobStatus; label: string }> = [
  { status: 'UNASSIGNED', label: 'Unassigned' },
  { status: 'ASSIGNED', label: 'Assigned' },
  { status: 'EN_ROUTE', label: 'En Route' },
  { status: 'ON_SITE', label: 'On Site' },
  { status: 'COMPLETED', label: 'Completed' },
];

interface JobLifecyclePanelProps {
  job: JobRecord;
  role: UserRole;
  currentUserId: string;
  businessTimezone: string;
  partsCount: number;
  onJobUpdated: (updated: JobRecord) => void;
  onRefreshRequested: () => Promise<void>;
}

export function JobLifecyclePanel({
  job,
  role,
  currentUserId,
  businessTimezone,
  partsCount,
  onJobUpdated,
  onRefreshRequested,
}: JobLifecyclePanelProps) {
  const [showCompleteForm, setShowCompleteForm] = useState(false);
  const [completionNote, setCompletionNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorState, setErrorState] = useState<{
    message: string;
    isConflict: boolean;
  } | null>(null);

  const isArchived = job.archivedAt !== null;
  const isAssignedTech =
    role === 'TECHNICIAN' &&
    job.assignedTechnicians.some((tech) => tech.id === currentUserId);
  const canAdvance =
    isAssignedTech &&
    !isArchived &&
    (job.status === 'ASSIGNED' ||
      job.status === 'EN_ROUTE' ||
      job.status === 'ON_SITE');

  const currentStepIndex = LIFECYCLE_STEPS.findIndex(
    (step) => step.status === job.status,
  );

  async function submitTransition(
    targetStatus: 'EN_ROUTE' | 'ON_SITE' | 'COMPLETED',
    note?: string,
  ) {
    if (isSubmitting || !canAdvance) {
      return;
    }

    setErrorState(null);
    setIsSubmitting(true);

    try {
      const payload: Record<string, unknown> = {
        status: targetStatus,
        expectedUpdatedAt: job.updatedAt,
      };
      if (targetStatus === 'COMPLETED') {
        payload.completionNote = note ?? '';
      }

      const response = await fetch(`/api/jobs/${job.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const body = (await response.json().catch(() => null)) as
        | JobRecord
        | ApiErrorBody
        | null;

      if (!response.ok) {
        setErrorState({
          message: extractErrorMessage(
            body as ApiErrorBody | null,
            'Failed to update job status.',
          ),
          isConflict: response.status === 409,
        });
        return;
      }

      const updated = body as JobRecord;
      setShowCompleteForm(false);
      setCompletionNote('');
      onJobUpdated(updated);
    } catch {
      setErrorState({
        message: 'Network error while updating job status.',
        isConflict: false,
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleRefreshClick() {
    setIsRefreshing(true);
    try {
      await onRefreshRequested();
      setErrorState(null);
      setShowCompleteForm(false);
    } finally {
      setIsRefreshing(false);
    }
  }

  function handleCompletionSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = completionNote.trim();
    if (!trimmed) {
      setErrorState({
        message: 'Completion note is required to complete the job.',
        isConflict: false,
      });
      return;
    }
    void submitTransition('COMPLETED', trimmed);
  }

  return (
    <section
      aria-labelledby="lifecycle-heading"
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="lifecycle-heading"
            className="text-sm font-semibold uppercase tracking-wider text-slate-500"
          >
            Job Lifecycle
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Forward-only execution status across dispatch and field completion.
          </p>
        </div>
        <StatusBadge status={job.status} />
      </div>

      {/* 5-step progress indicator */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {LIFECYCLE_STEPS.map((step, index) => {
          const isCompleted =
            job.status === 'COMPLETED' || index < currentStepIndex;
          const isCurrent =
            job.status !== 'COMPLETED' && index === currentStepIndex;

          return (
            <div
              key={step.status}
              className={`rounded-lg border px-3 py-2 text-xs ${
                isCurrent
                  ? 'border-sky-500 bg-sky-50 text-sky-900 ring-1 ring-sky-500/30'
                  : isCompleted
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-slate-200 bg-slate-50 text-slate-500'
              }`}
            >
              <div className="flex items-center justify-between gap-1 font-semibold">
                <span>{step.label}</span>
                <span aria-hidden="true">
                  {isCompleted ? '✓' : isCurrent ? '●' : String(index + 1)}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {job.status === 'COMPLETED' ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-4 text-sm text-emerald-950">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">Job Completed</span>
            {job.completedAt ? (
              <span className="text-xs text-emerald-800">
                Completed{' '}
                {formatDateTimeInBusinessTz(job.completedAt, businessTimezone)}
              </span>
            ) : null}
          </div>
          {job.completionNote ? (
            <p className="mt-2 whitespace-pre-wrap text-sm text-emerald-900">
              {job.completionNote}
            </p>
          ) : null}
        </div>
      ) : null}

      {errorState ? (
        <div
          role="alert"
          className="space-y-2 rounded-lg border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-900"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="font-semibold text-rose-950">
                {errorState.isConflict
                  ? 'Lifecycle Update Rejected'
                  : 'Status Update Error'}
              </p>
              <p className="mt-0.5 text-rose-800">{errorState.message}</p>
            </div>
            {errorState.isConflict ? (
              <button
                type="button"
                disabled={isRefreshing}
                onClick={() => void handleRefreshClick()}
                className="rounded-md border border-rose-300 bg-white px-2.5 py-1 text-xs font-semibold text-rose-900 hover:bg-rose-100 disabled:opacity-50"
              >
                {isRefreshing ? 'Refreshing...' : 'Refresh job'}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {canAdvance ? (
        <div className="border-t border-slate-100 pt-4">
          {job.status === 'ASSIGNED' ? (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void submitTransition('EN_ROUTE')}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSubmitting ? 'Updating...' : 'Start Travel'}
            </button>
          ) : null}

          {job.status === 'EN_ROUTE' ? (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void submitTransition('ON_SITE')}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSubmitting ? 'Updating...' : 'Mark On Site'}
            </button>
          ) : null}

          {job.status === 'ON_SITE' ? (
            !showCompleteForm ? (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    setErrorState(null);
                    setShowCompleteForm(true);
                  }}
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Complete Job
                </button>
                {partsCount === 0 ? (
                  <p className="text-xs text-amber-800">
                    Record at least one part used below before completing.
                  </p>
                ) : null}
              </div>
            ) : (
              <form
                onSubmit={handleCompletionSubmit}
                className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="completion-note"
                    className="text-sm font-semibold text-slate-900"
                  >
                    Completion Note
                  </label>
                  <span className="text-xs text-slate-500">
                    {completionNote.length}/4000
                  </span>
                </div>

                {partsCount === 0 ? (
                  <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    No parts have been recorded for this job yet. Completion
                    requires at least one recorded part.
                  </p>
                ) : null}

                <textarea
                  id="completion-note"
                  rows={3}
                  maxLength={4000}
                  value={completionNote}
                  onChange={(e) => setCompletionNote(e.target.value)}
                  disabled={isSubmitting}
                  placeholder="Describe the repair or verification performed before closing the job..."
                  className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
                />

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isSubmitting ? 'Completing...' : 'Confirm Completion'}
                  </button>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => {
                      setShowCompleteForm(false);
                      setErrorState(null);
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
