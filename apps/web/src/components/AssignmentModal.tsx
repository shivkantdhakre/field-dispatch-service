'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  ConflictAlert,
  extractConflictDetails,
} from '@/components/ConflictAlert';
import { StatusBadge, shortJobRef } from '@/components/JobBadges';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ModalDialog } from '@/components/ui/ModalDialog';
import { Select } from '@/components/ui/select';
import { formatDateTimeInBusinessTz, formatScheduledWindow } from '@/lib/datetime';
import { getUserInitials } from '@/lib/format';
import { getTechnicianProfileVisual } from '@/lib/technician-avatars';
import type {
  ActiveTechnicianSummary,
  AssignedTechnicianSummary,
  JobRecord,
  ScheduleConflictDetail,
} from '@/lib/types';

export function AssignmentModal({
  job: initialJob,
  businessTimezone,
  onClose,
  onJobUpdated,
}: {
  job: JobRecord;
  businessTimezone: string;
  onClose: () => void;
  onJobUpdated: (updatedJob: JobRecord) => void;
}) {
  const [job, setJob] = useState<JobRecord>(initialJob);
  const [technicians, setTechnicians] = useState<ActiveTechnicianSummary[]>([]);
  const [isLoadingTechs, setIsLoadingTechs] = useState(true);
  const [techLoadError, setTechLoadError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedTechId, setSelectedTechId] = useState('');

  const [replacingAssignmentId, setReplacingAssignmentId] = useState<
    string | null
  >(null);
  const [replacementTechId, setReplacementTechId] = useState('');
  const [removingAssignmentId, setRemovingAssignmentId] = useState<
    string | null
  >(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorData, setErrorData] = useState<{
    message: string;
    conflicts: ScheduleConflictDetail[];
  } | null>(null);

  useEffect(() => {
    setJob(initialJob);
  }, [initialJob]);

  const loadTechnicians = useCallback(async () => {
    setIsLoadingTechs(true);
    setTechLoadError(null);
    try {
      const res = await fetch('/api/technicians', { cache: 'no-store' });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as unknown;
        const msg =
          body && typeof body === 'object' && 'message' in body
            ? Array.isArray((body as { message?: unknown }).message)
              ? ((body as { message: unknown[] }).message).join(', ')
              : String((body as { message?: unknown }).message)
            : 'Unable to load active technicians.';
        throw new Error(msg);
      }
      const data = (await res.json()) as ActiveTechnicianSummary[];
      setTechnicians(data);
    } catch (err) {
      setTechLoadError(
        err instanceof Error ? err.message : 'Failed to load technicians.',
      );
    } finally {
      setIsLoadingTechs(false);
    }
  }, []);

  useEffect(() => {
    void loadTechnicians();
  }, [loadTechnicians]);

  const assignedIds = useMemo(
    () => new Set(job.assignedTechnicians.map((t) => t.id)),
    [job.assignedTechnicians],
  );

  const availableForAdd = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return technicians.filter((tech) => {
      if (assignedIds.has(tech.id)) return false;
      if (!query) return true;
      return (
        tech.name.toLowerCase().includes(query) ||
        tech.email.toLowerCase().includes(query)
      );
    });
  }, [technicians, assignedIds, searchTerm]);

  useEffect(() => {
    if (
      selectedTechId &&
      !availableForAdd.some((tech) => tech.id === selectedTechId)
    ) {
      setSelectedTechId('');
    }
  }, [availableForAdd, selectedTechId]);

  const isLockedJob = job.archivedAt !== null || job.status === 'COMPLETED';
  const isLastTechInProgress =
    job.assignedTechnicians.length === 1 &&
    (job.status === 'EN_ROUTE' || job.status === 'ON_SITE');

  const refreshJob = async () => {
    setIsRefreshing(true);
    try {
      const response = await fetch(`/api/jobs/${job.id}`, { cache: 'no-store' });
      if (!response.ok) {
        setErrorData({
          message: 'Unable to refresh job details right now.',
          conflicts: [],
        });
        return;
      }
      const latest = (await response.json()) as JobRecord;
      setJob(latest);
      onJobUpdated(latest);
      setErrorData(null);
      setSuccessMessage('Job state refreshed.');
    } catch {
      setErrorData({
        message: 'Network error while refreshing job state.',
        conflicts: [],
      });
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleAssign = async () => {
    if (!selectedTechId || isSubmitting || isLockedJob) return;
    setIsSubmitting(true);
    setErrorData(null);
    setSuccessMessage(null);
    try {
      const response = await fetch(`/api/jobs/${job.id}/assignments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ technicianId: selectedTechId }),
      });
      const payload = (await response.json().catch(() => null)) as unknown;
      if (!response.ok) {
        setErrorData(extractConflictDetails(payload));
        return;
      }
      const updated = payload as JobRecord;
      setJob(updated);
      onJobUpdated(updated);
      setSelectedTechId('');
      setSuccessMessage('Technician assigned successfully.');
      toast.success('Technician assigned.');
    } catch {
      setErrorData({
        message: 'Network error while assigning technician.',
        conflicts: [],
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmReplace = async (assignment: AssignedTechnicianSummary) => {
    if (!replacementTechId || !assignment.assignmentId || isSubmitting || isLockedJob) {
      return;
    }
    setIsSubmitting(true);
    setErrorData(null);
    setSuccessMessage(null);
    try {
      const response = await fetch(
        `/api/jobs/${job.id}/assignments/${assignment.assignmentId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ technicianId: replacementTechId }),
        },
      );
      const payload = (await response.json().catch(() => null)) as unknown;
      if (!response.ok) {
        setErrorData(extractConflictDetails(payload));
        return;
      }
      const updated = payload as JobRecord;
      setJob(updated);
      onJobUpdated(updated);
      setReplacingAssignmentId(null);
      setReplacementTechId('');
      setSuccessMessage('Technician reassigned atomically.');
      toast.success('Technician reassigned.');
    } catch {
      setErrorData({
        message: 'Network error while replacing technician.',
        conflicts: [],
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmRemove = async (assignment: AssignedTechnicianSummary) => {
    if (!assignment.assignmentId || isSubmitting || isLockedJob) return;
    setIsSubmitting(true);
    setErrorData(null);
    setSuccessMessage(null);
    try {
      const response = await fetch(
        `/api/jobs/${job.id}/assignments/${assignment.assignmentId}`,
        { method: 'DELETE' },
      );
      const payload = (await response.json().catch(() => null)) as unknown;
      if (!response.ok) {
        setErrorData(extractConflictDetails(payload));
        return;
      }
      const updated = payload as JobRecord;
      setJob(updated);
      onJobUpdated(updated);
      setRemovingAssignmentId(null);
      setSuccessMessage('Technician unassigned successfully.');
      toast.success('Technician removed from job.');
    } catch {
      setErrorData({
        message: 'Network error while unassigning technician.',
        conflicts: [],
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const replacementCandidates = (currentTechId: string) =>
    technicians.filter(
      (tech) =>
        tech.id !== currentTechId &&
        (!assignedIds.has(tech.id) || tech.id === currentTechId),
    );

  return (
    <ModalDialog
      open
      onOpenChange={(open) => {
        if (!open && !isSubmitting) onClose();
      }}
      ariaLabel="Manage technician assignments"
      title="Manage Technician Assignments"
    >
      <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-[#DCE6F5] bg-white px-6 py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-semibold text-[#64748B]">
              {shortJobRef(job.id)}
            </span>
            <StatusBadge status={job.status} />
          </div>
          <h2 className="mt-1.5 text-lg font-bold text-[#0B1D3A]">
            Manage Technician Assignments
          </h2>
          <p className="tabular-nums mt-0.5 text-xs text-[#475569]">
            {job.customerName} ·{' '}
            {formatScheduledWindow(
              job.scheduledStartAt,
              job.estimatedDurationMinutes,
              businessTimezone,
            )}
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          disabled={isSubmitting}
          onClick={onClose}
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Close</span>
        </Button>
      </div>

      <div className="space-y-6 p-6">
        {errorData ? (
          <ConflictAlert
            title={
              errorData.conflicts.length > 0
                ? 'Scheduling Conflict'
                : 'Assignment Error'
            }
            errorData={errorData}
            businessTimezone={businessTimezone}
            onRefreshJob={() => void refreshJob()}
            isRefreshing={isRefreshing}
          />
        ) : null}

        {successMessage ? (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-3.5 py-2.5 text-sm font-medium text-[#15803D]"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{successMessage}</span>
          </div>
        ) : null}

        {isLockedJob ? (
          <div className="rounded-xl border border-[#FDE047] bg-[#FEF9C3] px-4 py-3 text-sm font-medium text-[#854D0E]">
            {job.archivedAt
              ? 'Archived jobs cannot have technician assignments modified until restored.'
              : 'Completed jobs cannot have technician assignments modified.'}
          </div>
        ) : null}

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-[#475569]">
              Assigned Technicians ({job.assignedTechnicians.length})
            </h3>
            {isLastTechInProgress ? (
              <span className="text-xs font-medium text-[#B45309]">
                In-progress job: replace rather than leaving 0 technicians
              </span>
            ) : null}
          </div>

          {job.assignedTechnicians.length === 0 ? (
            <p className="mt-2.5 rounded-xl border border-dashed border-[#B6C8E2] bg-[#F5F8FD] px-4 py-3.5 text-sm text-[#64748B]">
              No technicians currently assigned. Job status is Unassigned.
            </p>
          ) : (
            <ul className="mt-2.5 space-y-2.5">
              {job.assignedTechnicians.map((tech) => {
                const isReplacing =
                  replacingAssignmentId === tech.assignmentId;
                const isRemoving = removingAssignmentId === tech.assignmentId;
                const candidates = replacementCandidates(tech.id);
                const visual = getTechnicianProfileVisual(tech.name);

                return (
                  <li
                    key={tech.assignmentId || tech.id}
                    className="rounded-xl border border-[#DCE6F5] bg-[#F5F8FD] p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Avatar className="h-8 w-8">
                          {visual ? (
                            <AvatarImage src={visual.avatarUrl} alt={tech.name} />
                          ) : null}
                          <AvatarFallback className="text-[11px]">
                            {getUserInitials(tech.name)}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#0B1D3A]">
                            {tech.name}
                          </p>
                          {tech.assignedAt ? (
                            <p className="tabular-nums text-xs text-[#64748B]">
                              Assigned{' '}
                              {formatDateTimeInBusinessTz(
                                tech.assignedAt,
                                businessTimezone,
                              )}
                            </p>
                          ) : null}
                        </div>
                      </div>

                      {tech.assignmentId && !isLockedJob ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            variant="secondary"
                            size="xs"
                            disabled={isSubmitting}
                            onClick={() => {
                              setRemovingAssignmentId(null);
                              setErrorData(null);
                              if (isReplacing) {
                                setReplacingAssignmentId(null);
                                setReplacementTechId('');
                              } else {
                                setReplacingAssignmentId(tech.assignmentId);
                                setReplacementTechId('');
                              }
                            }}
                          >
                            <ArrowLeftRight
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                            <span>{isReplacing ? 'Cancel' : 'Replace'}</span>
                          </Button>
                          <Button
                            variant="dangerOutline"
                            size="xs"
                            disabled={isSubmitting}
                            onClick={() => {
                              setReplacingAssignmentId(null);
                              setErrorData(null);
                              setRemovingAssignmentId(
                                isRemoving ? null : tech.assignmentId,
                              );
                            }}
                            className="bg-white"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                            <span>Remove</span>
                          </Button>
                        </div>
                      ) : null}
                    </div>

                    {isReplacing ? (
                      <div className="mt-3 flex flex-col gap-2 border-t border-[#DCE6F5] pt-3 sm:flex-row sm:items-center">
                        <div className="min-w-0 flex-1">
                          <Select
                            aria-label={`Replacement technician for ${tech.name}`}
                            value={replacementTechId}
                            onChange={(e) =>
                              setReplacementTechId(e.target.value)
                            }
                            disabled={isSubmitting || candidates.length === 0}
                            className="h-9 text-xs"
                          >
                            <option value="">
                              {candidates.length === 0
                                ? 'No other active technician accounts to select'
                                : 'Select replacement technician…'}
                            </option>
                            {candidates.map((candidate) => (
                              <option key={candidate.id} value={candidate.id}>
                                {candidate.name} ({candidate.email})
                              </option>
                            ))}
                          </Select>
                        </div>
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={isSubmitting || !replacementTechId}
                          onClick={() => void handleConfirmReplace(tech)}
                        >
                          {isSubmitting ? 'Replacing…' : 'Confirm Replace'}
                        </Button>
                      </div>
                    ) : null}

                    {isRemoving ? (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border-t border-[#FECACA] bg-[#FEF2F2] p-2.5 text-xs text-[#991B1B]">
                        <span className="font-medium">
                          {job.assignedTechnicians.length === 1 &&
                          job.status === 'ASSIGNED'
                            ? 'Removing the last technician will revert this job to Unassigned.'
                            : isLastTechInProgress
                              ? 'This job is in progress. Removing the last technician will be refused unless replaced.'
                              : `Unassign ${tech.name} from this job?`}
                        </span>
                        <div className="flex items-center gap-2">
                          <Button
                            variant="secondary"
                            size="xs"
                            disabled={isSubmitting}
                            onClick={() => setRemovingAssignmentId(null)}
                          >
                            Cancel
                          </Button>
                          <Button
                            variant="danger"
                            size="xs"
                            disabled={isSubmitting}
                            onClick={() => void handleConfirmRemove(tech)}
                          >
                            {isSubmitting ? 'Removing…' : 'Confirm Remove'}
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {!isLockedJob ? (
          <div className="border-t border-[#DCE6F5] pt-5">
            <h3 className="text-xs font-semibold text-[#475569]">
              Add Technician
            </h3>

            {techLoadError ? (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
                <span>{techLoadError}</span>
                <Button
                  variant="dangerOutline"
                  size="xs"
                  onClick={() => void loadTechnicians()}
                  className="bg-white"
                >
                  Retry
                </Button>
              </div>
            ) : (
              <div className="mt-2.5 space-y-3">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                    aria-hidden="true"
                  />
                  <Input
                    type="search"
                    aria-label="Filter technicians"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Filter technicians by name or email…"
                    disabled={isLoadingTechs}
                    className="pl-9"
                  />
                </div>

                <div className="flex flex-col gap-2 sm:flex-row">
                  <div className="min-w-0 flex-1">
                    <Select
                      aria-label="Select technician to assign"
                      value={selectedTechId}
                      onChange={(e) => setSelectedTechId(e.target.value)}
                      disabled={isLoadingTechs || isSubmitting}
                    >
                      <option value="">
                        {isLoadingTechs
                          ? 'Loading active technicians…'
                          : availableForAdd.length === 0
                            ? 'No matching unassigned technicians'
                            : 'Choose an active technician…'}
                      </option>
                      {availableForAdd.map((tech) => (
                        <option key={tech.id} value={tech.id}>
                          {tech.name} ({tech.email})
                        </option>
                      ))}
                    </Select>
                  </div>

                  <Button
                    variant="primary"
                    size="md"
                    disabled={isSubmitting || isLoadingTechs || !selectedTechId}
                    onClick={() => void handleAssign()}
                  >
                    <UserPlus className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {isSubmitting ? 'Assigning…' : 'Assign Technician'}
                    </span>
                  </Button>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </ModalDialog>
  );
}
