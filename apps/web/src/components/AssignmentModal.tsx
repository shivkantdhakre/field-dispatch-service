'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  formatDateTimeInBusinessTz,
  formatScheduledWindow,
} from '@/lib/datetime';
import type {
  ActiveTechnicianSummary,
  ApiErrorBody,
  JobRecord,
} from '@/lib/types';
import { ConflictAlert, extractErrorMessage } from './ConflictAlert';
import { StatusBadge, shortJobRef } from './JobBadges';

interface AssignmentModalProps {
  job: JobRecord;
  businessTimezone: string;
  onClose: () => void;
  onJobUpdated: (updatedJob: JobRecord) => void;
}

export function AssignmentModal({
  job: initialJob,
  businessTimezone,
  onClose,
  onJobUpdated,
}: AssignmentModalProps) {
  const [job, setJob] = useState<JobRecord>(initialJob);
  const [technicians, setTechnicians] = useState<ActiveTechnicianSummary[]>([]);
  const [isLoadingTechs, setIsLoadingTechs] = useState(true);
  const [techLoadError, setTechLoadError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTechnicianId, setSelectedTechnicianId] = useState('');

  const [reassigningAssignmentId, setReassigningAssignmentId] = useState<
    string | null
  >(null);
  const [replacementTechnicianId, setReplacementTechnicianId] = useState('');
  const [confirmRemoveAssignmentId, setConfirmRemoveAssignmentId] = useState<
    string | null
  >(null);

  const [isMutating, setIsMutating] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [actionError, setActionError] = useState<ApiErrorBody | string | null>(
    null,
  );
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  useEffect(() => {
    setJob(initialJob);
  }, [initialJob]);

  const loadTechnicians = useCallback(async () => {
    setIsLoadingTechs(true);
    setTechLoadError(null);
    try {
      const response = await fetch('/api/technicians', { cache: 'no-store' });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as ApiErrorBody | null;
        throw new Error(
          extractErrorMessage(body, 'Failed to load active technicians'),
        );
      }
      const list = (await response.json()) as ActiveTechnicianSummary[];
      setTechnicians(list);
    } catch (error) {
      setTechLoadError(
        error instanceof Error
          ? error.message
          : 'Unable to load active technicians',
      );
    } finally {
      setIsLoadingTechs(false);
    }
  }, []);

  useEffect(() => {
    void loadTechnicians();
  }, [loadTechnicians]);

  const assignedTechIds = useMemo(
    () => new Set(job.assignedTechnicians.map((tech) => tech.id)),
    [job.assignedTechnicians],
  );

  const availableTechnicians = useMemo(
    () => technicians.filter((tech) => !assignedTechIds.has(tech.id)),
    [technicians, assignedTechIds],
  );

  const filteredAddTechnicians = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return technicians;
    }
    return technicians.filter(
      (tech) =>
        tech.name.toLowerCase().includes(q) ||
        tech.email.toLowerCase().includes(q),
    );
  }, [technicians, searchQuery]);

  useEffect(() => {
    if (
      selectedTechnicianId &&
      (!availableTechnicians.some((t) => t.id === selectedTechnicianId) ||
        !filteredAddTechnicians.some((t) => t.id === selectedTechnicianId))
    ) {
      setSelectedTechnicianId('');
    }
  }, [availableTechnicians, filteredAddTechnicians, selectedTechnicianId]);

  const isLockedJob = job.archivedAt !== null || job.status === 'COMPLETED';
  const isLastTechInProgress =
    job.assignedTechnicians.length === 1 &&
    (job.status === 'EN_ROUTE' || job.status === 'ON_SITE');

  async function refreshLatestJob() {
    setIsRefreshing(true);
    try {
      const response = await fetch(`/api/jobs/${job.id}`, {
        cache: 'no-store',
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as ApiErrorBody | null;
        setActionError(
          extractErrorMessage(body, 'Failed to refresh job details'),
        );
        return;
      }
      const fresh = (await response.json()) as JobRecord;
      setJob(fresh);
      onJobUpdated(fresh);
      setActionError(null);
      setStatusFeedback('Refreshed latest job assignments from server.');
    } catch {
      setActionError('Network error while refreshing job.');
    } finally {
      setIsRefreshing(false);
    }
  }

  async function handleAssign(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedTechnicianId || isMutating || isLockedJob) {
      return;
    }

    setActionError(null);
    setStatusFeedback(null);
    setIsMutating(true);

    try {
      const response = await fetch(`/api/jobs/${job.id}/assignments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ technicianId: selectedTechnicianId }),
      });

      const body = (await response.json().catch(() => null)) as
        | JobRecord
        | ApiErrorBody
        | null;

      if (!response.ok) {
        setActionError(
          (body as ApiErrorBody | null) ?? 'Failed to assign technician.',
        );
        return;
      }

      const updated = body as JobRecord;
      setJob(updated);
      onJobUpdated(updated);
      setSelectedTechnicianId('');
      setStatusFeedback('Technician assigned successfully.');
    } catch {
      setActionError('Network error while assigning technician.');
    } finally {
      setIsMutating(false);
    }
  }

  async function handleRemove(assignmentId: string) {
    if (isMutating || isLockedJob) {
      return;
    }

    setActionError(null);
    setStatusFeedback(null);
    setIsMutating(true);

    try {
      const response = await fetch(
        `/api/jobs/${job.id}/assignments/${assignmentId}`,
        {
          method: 'DELETE',
        },
      );

      const body = (await response.json().catch(() => null)) as
        | JobRecord
        | ApiErrorBody
        | null;

      if (!response.ok) {
        setActionError(
          (body as ApiErrorBody | null) ?? 'Failed to unassign technician.',
        );
        return;
      }

      const updated = body as JobRecord;
      setJob(updated);
      onJobUpdated(updated);
      setConfirmRemoveAssignmentId(null);
      setStatusFeedback('Technician unassigned successfully.');
    } catch {
      setActionError('Network error while removing assignment.');
    } finally {
      setIsMutating(false);
    }
  }

  async function handleReassign(assignmentId: string) {
    if (!replacementTechnicianId || isMutating || isLockedJob) {
      return;
    }

    setActionError(null);
    setStatusFeedback(null);
    setIsMutating(true);

    try {
      const response = await fetch(
        `/api/jobs/${job.id}/assignments/${assignmentId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ technicianId: replacementTechnicianId }),
        },
      );

      const body = (await response.json().catch(() => null)) as
        | JobRecord
        | ApiErrorBody
        | null;

      if (!response.ok) {
        setActionError(
          (body as ApiErrorBody | null) ?? 'Failed to reassign technician.',
        );
        return;
      }

      const updated = body as JobRecord;
      setJob(updated);
      onJobUpdated(updated);
      setReassigningAssignmentId(null);
      setReplacementTechnicianId('');
      setStatusFeedback('Technician reassigned atomically.');
    } catch {
      setActionError('Network error while reassigning technician.');
    } finally {
      setIsMutating(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="assignment-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-semibold text-slate-500">
                {shortJobRef(job.id)}
              </span>
              <StatusBadge status={job.status} />
            </div>
            <h2
              id="assignment-modal-title"
              className="mt-1 text-lg font-bold text-slate-900"
            >
              Manage Technician Assignments
            </h2>
            <p className="text-sm text-slate-600">
              {job.customerName} ·{' '}
              {formatScheduledWindow(
                job.scheduledStartAt,
                job.estimatedDurationMinutes,
                businessTimezone,
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
          >
            Close
          </button>
        </div>

        <div className="space-y-5 p-6">
          {actionError ? (
            <ConflictAlert
              error={actionError}
              businessTimezone={businessTimezone}
              onRefresh={() => void refreshLatestJob()}
              isRefreshing={isRefreshing}
            />
          ) : null}

          {statusFeedback ? (
            <div
              role="status"
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800"
            >
              {statusFeedback}
            </div>
          ) : null}

          {isLockedJob ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              {job.archivedAt
                ? 'Archived jobs cannot have technician assignments modified until restored.'
                : 'Completed jobs cannot have technician assignments modified.'}
            </div>
          ) : null}

          {/* Current active assignments */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Assigned Technicians ({job.assignedTechnicians.length})
              </h3>
              {isLastTechInProgress ? (
                <span className="text-xs font-medium text-amber-700">
                  In-progress job: replace rather than leaving 0 technicians
                </span>
              ) : null}
            </div>

            {job.assignedTechnicians.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-sm text-slate-500">
                No technicians currently assigned. Job status is Unassigned.
              </div>
            ) : (
              <ul className="space-y-2.5">
                {job.assignedTechnicians.map((tech) => {
                  const isReassigning =
                    reassigningAssignmentId === tech.assignmentId;
                  const isConfirmingRemove =
                    confirmRemoveAssignmentId === tech.assignmentId;

                  return (
                    <li
                      key={tech.assignmentId}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-slate-900">
                            {tech.name}
                          </p>
                          <p className="text-xs text-slate-500">
                            Assigned{' '}
                            {formatDateTimeInBusinessTz(
                              tech.assignedAt,
                              businessTimezone,
                            )}
                          </p>
                        </div>

                        {!isLockedJob ? (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isMutating}
                              onClick={() => {
                                setConfirmRemoveAssignmentId(null);
                                setActionError(null);
                                setReassigningAssignmentId(
                                  isReassigning ? null : tech.assignmentId,
                                );
                                setReplacementTechnicianId('');
                              }}
                              className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                            >
                              {isReassigning ? 'Cancel Replace' : 'Replace'}
                            </button>
                            <button
                              type="button"
                              disabled={isMutating}
                              onClick={() => {
                                setReassigningAssignmentId(null);
                                setActionError(null);
                                setConfirmRemoveAssignmentId(
                                  isConfirmingRemove ? null : tech.assignmentId,
                                );
                              }}
                              className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                            >
                              {isConfirmingRemove ? 'Cancel' : 'Remove'}
                            </button>
                          </div>
                        ) : null}
                      </div>

                      {isReassigning ? (
                        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3">
                          <select
                            aria-label={`Replacement technician for ${tech.name}`}
                            value={replacementTechnicianId}
                            onChange={(e) =>
                              setReplacementTechnicianId(e.target.value)
                            }
                            disabled={isMutating || availableTechnicians.length === 0}
                            className="min-w-[220px] flex-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
                          >
                            <option value="">
                              {availableTechnicians.length === 0
                                ? 'No other active technician accounts to select'
                                : 'Select replacement technician...'}
                            </option>
                            {availableTechnicians.map((candidate) => (
                              <option key={candidate.id} value={candidate.id}>
                                {candidate.name} ({candidate.email})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={!replacementTechnicianId || isMutating}
                            onClick={() =>
                              void handleReassign(tech.assignmentId)
                            }
                            className="rounded-md bg-sky-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {isMutating ? 'Replacing...' : 'Confirm Replace'}
                          </button>
                        </div>
                      ) : null}

                      {isConfirmingRemove ? (
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-rose-200 bg-rose-50/70 p-2.5 text-xs text-rose-900">
                          <span>
                            {job.assignedTechnicians.length === 1 &&
                            job.status === 'ASSIGNED'
                              ? 'Removing the last technician will revert this job to Unassigned.'
                              : isLastTechInProgress
                                ? 'This job is in progress. Removing the last technician will be refused unless replaced.'
                                : `Remove ${tech.name} from this job?`}
                          </span>
                          <button
                            type="button"
                            disabled={isMutating}
                            onClick={() =>
                              void handleRemove(tech.assignmentId)
                            }
                            className="rounded-md bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
                          >
                            {isMutating ? 'Removing...' : 'Confirm Remove'}
                          </button>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Add technician */}
          {!isLockedJob ? (
            <form
              onSubmit={handleAssign}
              className="space-y-3 border-t border-slate-200 pt-5"
            >
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Add Technician
              </h3>

              {techLoadError ? (
                <div className="flex items-center justify-between rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  <span>{techLoadError}</span>
                  <button
                    type="button"
                    onClick={() => void loadTechnicians()}
                    className="font-semibold underline"
                  >
                    Retry
                  </button>
                </div>
              ) : isLoadingTechs ? (
                <p className="text-sm text-slate-500">
                  Loading active technicians...
                </p>
              ) : technicians.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No active technician accounts found in the system.
                </p>
              ) : (
                <>
                  <div>
                    <label
                      htmlFor="technician-search"
                      className="sr-only"
                    >
                      Search technicians
                    </label>
                    <input
                      id="technician-search"
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter technicians by name or email..."
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
                    />
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <select
                      aria-label="Select technician to assign"
                      value={selectedTechnicianId}
                      onChange={(e) => setSelectedTechnicianId(e.target.value)}
                      disabled={isMutating}
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
                    >
                      <option value="">
                        {availableTechnicians.length === 0
                          ? 'All active technicians are already assigned'
                          : 'Choose an active technician...'}
                      </option>
                      {filteredAddTechnicians.map((tech) => {
                        const alreadyAssigned = assignedTechIds.has(tech.id);
                        return (
                          <option
                            key={tech.id}
                            value={tech.id}
                            disabled={alreadyAssigned}
                          >
                            {tech.name} ({tech.email})
                            {alreadyAssigned ? ' — Already assigned' : ''}
                          </option>
                        );
                      })}
                    </select>
                    <button
                      type="submit"
                      disabled={!selectedTechnicianId || isMutating}
                      className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isMutating ? 'Assigning...' : 'Assign Technician'}
                    </button>
                  </div>
                </>
              )}
            </form>
          ) : null}
        </div>
      </div>
    </div>
  );
}
