'use client';

import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  CircleDashed,
  Info,
  Truck,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  ConflictAlert,
  extractConflictDetails,
} from '@/components/ConflictAlert';
import { StatusBadge } from '@/components/JobBadges';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { notifyLateAlertsChanged } from '@/lib/alerts-events';
import { formatDateTimeInBusinessTz } from '@/lib/datetime';
import type {
  JobRecord,
  JobStatus,
  ScheduleConflictDetail,
} from '@/lib/types';
import { cn } from '@/lib/utils';

const LIFECYCLE_STEPS: Array<{
  status: JobStatus;
  label: string;
  Icon: typeof CircleDashed;
}> = [
  { status: 'UNASSIGNED', label: 'Unassigned', Icon: CircleDashed },
  { status: 'ASSIGNED', label: 'Assigned', Icon: UserCheck },
  { status: 'EN_ROUTE', label: 'En Route', Icon: Truck },
  { status: 'ON_SITE', label: 'On Site', Icon: Wrench },
  { status: 'COMPLETED', label: 'Completed', Icon: CheckCircle2 },
];

export function JobLifecyclePanel({
  job,
  businessTimezone,
  currentUserId,
  isTechnician,
  partsCount,
  onJobUpdated,
  onRefreshJob,
  onLifecycleSuccess,
}: {
  job: JobRecord;
  businessTimezone: string;
  currentUserId: string;
  isTechnician: boolean;
  partsCount: number;
  onJobUpdated: (updatedJob: JobRecord) => void;
  onRefreshJob: () => Promise<void>;
  onLifecycleSuccess: () => void;
}) {
  const [isUpdating, setIsUpdating] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCompleteForm, setShowCompleteForm] = useState(false);
  const [completionNote, setCompletionNote] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [errorData, setErrorData] = useState<{
    message: string;
    conflicts: ScheduleConflictDetail[];
  } | null>(null);

  const isArchived = job.archivedAt !== null;
  const isCompleted = job.status === 'COMPLETED';
  const isAssignedToCurrentTechnician =
    isTechnician && job.assignedTechnicians.some((t) => t.id === currentUserId);
  const canTechnicianAct =
    isAssignedToCurrentTechnician && !isArchived && !isCompleted;

  const currentIndex = LIFECYCLE_STEPS.findIndex(
    (s) => s.status === job.status,
  );

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await onRefreshJob();
      setErrorData(null);
      setValidationError(null);
    } finally {
      setIsRefreshing(false);
    }
  };

  const performTransition = async (
    targetStatus: 'EN_ROUTE' | 'ON_SITE' | 'COMPLETED',
    note?: string,
  ) => {
    if (isUpdating || !canTechnicianAct) {
      return;
    }
    setErrorData(null);
    setValidationError(null);
    setIsUpdating(true);

    try {
      const response = await fetch(`/api/jobs/${job.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: targetStatus,
          expectedUpdatedAt: job.updatedAt,
          ...(targetStatus === 'COMPLETED' ? { completionNote: note } : {}),
        }),
      });
      const payload = (await response.json().catch(() => null)) as unknown;

      if (!response.ok) {
        setErrorData(extractConflictDetails(payload));
        return;
      }

      const updated = payload as JobRecord;
      onJobUpdated(updated);
      setShowCompleteForm(false);
      setCompletionNote('');
      onLifecycleSuccess();
      notifyLateAlertsChanged();
      toast.success(
        targetStatus === 'COMPLETED'
          ? 'Job marked completed.'
          : `Status updated to ${
              LIFECYCLE_STEPS.find((s) => s.status === targetStatus)?.label ??
              targetStatus
            }.`,
      );
    } catch {
      setErrorData({
        message: 'Network error while updating job status.',
        conflicts: [],
      });
    } finally {
      setIsUpdating(false);
    }
  };

  const handleCompleteSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = completionNote.trim();
    if (!trimmed) {
      setValidationError(
        'Please provide a completion note summarizing the work performed.',
      );
      return;
    }
    await performTransition('COMPLETED', trimmed);
  };

  return (
    <section
      aria-labelledby="job-lifecycle-heading"
      className="fsd-surface p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="job-lifecycle-heading"
            className="text-base font-bold text-[#0B1D3A]"
          >
            Job Lifecycle
          </h2>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Forward-only dispatch and field completion progress
          </p>
        </div>
        <StatusBadge status={job.status} />
      </div>

      {/* 5-stage progress rail + connected stepper */}
      <div className="mt-4 space-y-2.5">
        <Progress
          value={
            isCompleted
              ? 100
              : Math.max(8, ((Math.max(0, currentIndex) + 1) / LIFECYCLE_STEPS.length) * 100)
          }
          aria-label="Job lifecycle completion progress"
          indicatorClassName={isCompleted ? 'bg-[#15803D]' : 'bg-[#1D4ED8]'}
        />
        <ol
          aria-label="Lifecycle stages"
          className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 xl:grid-cols-5"
        >
          {LIFECYCLE_STEPS.map((step, index) => {
            const isCurrent = step.status === job.status;
            const isReached =
              isCompleted || (currentIndex >= 0 && index < currentIndex);
            const Icon = step.Icon;

            return (
              <li
                key={step.status}
                className={cn(
                  'flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors',
                  isCurrent
                    ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1E40AF]'
                    : isReached
                      ? 'border-transparent bg-[#F0FDF4] text-[#15803D]'
                      : 'border-transparent bg-[#F5F8FD] text-[#64748B]',
                )}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{step.label}</span>
                </span>
                <span className="shrink-0 font-mono text-[11px]" aria-hidden="true">
                  {isReached ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : isCurrent ? (
                    <span className="inline-block h-2 w-2 rounded-full bg-[#1D4ED8]" />
                  ) : (
                    index + 1
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      </div>

      {errorData ? (
        <div className="mt-4">
          <ConflictAlert
            title="Lifecycle Update Rejected"
            errorData={errorData}
            businessTimezone={businessTimezone}
            onRefreshJob={() => void handleRefresh()}
            isRefreshing={isRefreshing}
          />
        </div>
      ) : null}

      {isCompleted ? (
        <div className="mt-4 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] p-4 text-sm text-[#14532D]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-bold">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Job Completed</span>
            </span>
            {job.completedAt ? (
              <span className="tabular-nums text-xs text-[#15803D]">
                Completed{' '}
                {formatDateTimeInBusinessTz(job.completedAt, businessTimezone)}
              </span>
            ) : null}
          </div>
          {job.completionNote ? (
            <p className="mt-2 whitespace-pre-wrap break-words text-sm text-[#14532D]">
              {job.completionNote}
            </p>
          ) : null}
        </div>
      ) : null}

      {canTechnicianAct ? (
        <div className="mt-4 border-t border-[#DCE6F5] pt-4">
          {job.status === 'ASSIGNED' ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[#475569]">
                Ready to begin travel to the service site?
              </p>
              <Button
                variant="primary"
                size="md"
                disabled={isUpdating}
                onClick={() => void performTransition('EN_ROUTE')}
              >
                <Truck className="h-4 w-4" aria-hidden="true" />
                <span>{isUpdating ? 'Updating…' : 'Start Travel'}</span>
              </Button>
            </div>
          ) : null}

          {job.status === 'EN_ROUTE' ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[#475569]">
                Arrived at customer location and starting inspection?
              </p>
              <Button
                variant="primary"
                size="md"
                disabled={isUpdating}
                onClick={() => void performTransition('ON_SITE')}
              >
                <Wrench className="h-4 w-4" aria-hidden="true" />
                <span>{isUpdating ? 'Updating…' : 'Mark On Site'}</span>
              </Button>
            </div>
          ) : null}

          {job.status === 'ON_SITE' ? (
            <div className="space-y-3">
              {!showCompleteForm ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2 text-xs text-[#475569]">
                    <Info
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1D4ED8]"
                      aria-hidden="true"
                    />
                    <span>
                      Record at least one part used below before completing this
                      visit ({partsCount} recorded so far).
                    </span>
                  </div>
                  <Button
                    variant="success"
                    size="md"
                    disabled={isUpdating}
                    onClick={() => {
                      setShowCompleteForm(true);
                      setErrorData(null);
                      setValidationError(null);
                    }}
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>Complete Job</span>
                  </Button>
                </div>
              ) : (
                <form
                  onSubmit={handleCompleteSubmit}
                  className="space-y-3 rounded-xl border border-[#DCE6F5] bg-[#F5F8FD] p-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="completion-note"
                        className="block text-xs font-semibold text-[#334155]"
                      >
                        Completion Note
                      </label>
                      <span className="tabular-nums font-mono text-[11px] text-[#64748B]">
                        {completionNote.length}/4000
                      </span>
                    </div>
                    <Textarea
                      id="completion-note"
                      rows={3}
                      maxLength={4000}
                      value={completionNote}
                      onChange={(e) => setCompletionNote(e.target.value)}
                      placeholder="Summarize repairs, tests verified, and handover notes…"
                      disabled={isUpdating}
                      className="mt-1.5"
                    />
                  </div>

                  {partsCount === 0 ? (
                    <p className="rounded-lg border border-[#FDE047] bg-[#FEF9C3] px-3 py-2 text-xs font-medium text-[#854D0E]">
                      No parts have been recorded for this job yet. Completion
                      requires at least one recorded part.
                    </p>
                  ) : null}

                  {validationError ? (
                    <p
                      role="alert"
                      className="text-xs font-semibold text-[#B91C1C]"
                    >
                      {validationError}
                    </p>
                  ) : null}

                  <div className="flex flex-wrap justify-end gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={isUpdating}
                      onClick={() => {
                        setShowCompleteForm(false);
                        setValidationError(null);
                      }}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      variant="success"
                      size="sm"
                      disabled={isUpdating}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {isUpdating ? 'Completing…' : 'Confirm Completion'}
                      </span>
                    </Button>
                  </div>
                </form>
              )}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
