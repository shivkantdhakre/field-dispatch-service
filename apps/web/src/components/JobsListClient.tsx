'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  CheckCircle2,
  FilterX,
  Layers,
  Plus,
  Search,
  UserPlus,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { AssignmentModal } from '@/components/AssignmentModal';
import { DailyCsvExportControl } from '@/components/DailyCsvExportControl';
import {
  EmptyFilterIllustration,
  NoJobsIllustration,
} from '@/components/illustrations/DispatchVisuals';
import {
  PriorityBadge,
  StatusBadge,
  shortJobRef,
} from '@/components/JobBadges';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { ConfirmActionDialog } from '@/components/ui/ConfirmActionDialog';
import { Input } from '@/components/ui/input';
import { ModalDialog } from '@/components/ui/ModalDialog';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { notifyLateAlertsChanged } from '@/lib/alerts-events';
import { formatDateTimeInBusinessTz } from '@/lib/datetime';
import { getUserInitials } from '@/lib/format';
import { getTechnicianProfileVisual } from '@/lib/technician-avatars';
import type {
  ActiveTechnicianSummary,
  BulkAssignResponse,
  JobPriority,
  JobRecord,
  JobSortField,
  JobStatus,
  PaginatedJobsResponse,
  SortOrder,
  UserRole,
} from '@/lib/types';
import { cn } from '@/lib/utils';

const STATUS_OPTIONS: Array<{ value: '' | JobStatus; label: string }> = [
  { value: '', label: 'All statuses' },
  { value: 'UNASSIGNED', label: 'Unassigned' },
  { value: 'ASSIGNED', label: 'Assigned' },
  { value: 'EN_ROUTE', label: 'En Route' },
  { value: 'ON_SITE', label: 'On Site' },
  { value: 'COMPLETED', label: 'Completed' },
];

const PRIORITY_OPTIONS: Array<{ value: '' | JobPriority; label: string }> = [
  { value: '', label: 'All priorities' },
  { value: 'URGENT', label: 'Urgent' },
  { value: 'HIGH', label: 'High' },
  { value: 'NORMAL', label: 'Normal' },
  { value: 'LOW', label: 'Low' },
];

const SORT_BY_OPTIONS: Array<{ value: JobSortField; label: string }> = [
  { value: 'scheduledStartAt', label: 'Scheduled Start' },
  { value: 'createdAt', label: 'Created At' },
  { value: 'updatedAt', label: 'Last Updated' },
  { value: 'customerName', label: 'Customer Name' },
];

const MAX_BULK_SELECTION = 50;

function extractErrorMessage(payload: unknown, fallback: string): string {
  if (payload && typeof payload === 'object' && 'message' in payload) {
    const raw = (payload as { message?: string | string[] }).message;
    if (Array.isArray(raw)) return raw.join(', ');
    if (typeof raw === 'string' && raw.trim()) return raw;
  }
  return fallback;
}

function isJobBulkEligible(job: JobRecord): boolean {
  return job.archivedAt === null && job.status !== 'COMPLETED';
}

export function JobsListClient({
  role,
  businessTimezone,
  defaultExportDate,
  initialBulkMode = false,
  initialStatus = '',
  initialTechnicianId = '',
}: {
  role: UserRole;
  businessTimezone: string;
  defaultExportDate?: string;
  initialBulkMode?: boolean;
  initialStatus?: '' | JobStatus;
  initialTechnicianId?: string;
}) {
  const fallbackExportDate = useMemo(() => {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: businessTimezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const get = (t: Intl.DateTimeFormatPartTypes) =>
      parts.find((p) => p.type === t)?.value ?? '01';
    return `${get('year')}-${get('month')}-${get('day')}`;
  }, [businessTimezone]);
  const isDispatcher = role === 'DISPATCHER';

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | JobStatus>(
    initialStatus,
  );
  const [priorityFilter, setPriorityFilter] = useState<'' | JobPriority>('');
  const [technicianIdFilter, setTechnicianIdFilter] =
    useState(initialTechnicianId);
  const [scheduledFrom, setScheduledFrom] = useState('');
  const [scheduledTo, setScheduledTo] = useState('');
  const [sortBy, setSortBy] = useState<JobSortField>('scheduledStartAt');
  const [sortOrder, setSortOrder] = useState<SortOrder>('asc');
  const [includeArchived, setIncludeArchived] = useState(false);

  const [jobsData, setJobsData] = useState<PaginatedJobsResponse | null>(
    null,
  );
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyJobId, setBusyJobId] = useState<string | null>(null);
  const [confirmArchiveJob, setConfirmArchiveJob] = useState<{
    job: JobRecord;
    action: 'archive' | 'restore';
  } | null>(null);
  const [managingJob, setManagingJob] = useState<JobRecord | null>(null);

  const [technicians, setTechnicians] = useState<ActiveTechnicianSummary[]>([]);
  const [isLoadingTechs, setIsLoadingTechs] = useState(false);
  const [techLoadError, setTechLoadError] = useState<string | null>(null);
  const [selectedJobsMap, setSelectedJobsMap] = useState<
    Record<string, JobRecord>
  >({});
  const [bulkTechId, setBulkTechId] = useState('');
  const [showBulkConfirm, setShowBulkConfirm] = useState(false);
  const [isBulkSubmitting, setIsBulkSubmitting] = useState(false);
  const [bulkSubmitError, setBulkSubmitError] = useState<string | null>(null);
  const [bulkOutcome, setBulkOutcome] = useState<BulkAssignResponse | null>(
    null,
  );
  const [outcomeJobNames, setOutcomeJobNames] = useState<
    Record<string, string>
  >({});

  const activeAbortRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === debouncedQuery) {
      return;
    }
    const timer = window.setTimeout(() => {
      setPage(1);
      setDebouncedQuery(trimmed);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, debouncedQuery]);

  const loadTechnicians = useCallback(async () => {
    if (!isDispatcher) return;
    setIsLoadingTechs(true);
    setTechLoadError(null);
    try {
      const res = await fetch('/api/technicians', { cache: 'no-store' });
      if (!res.ok) {
        const payload = (await res.json().catch(() => null)) as unknown;
        setTechLoadError(
          extractErrorMessage(payload, 'Unable to load active technicians.'),
        );
        return;
      }
      const data = (await res.json()) as ActiveTechnicianSummary[];
      setTechnicians(data);
    } catch {
      setTechLoadError('Network error while loading active technicians.');
    } finally {
      setIsLoadingTechs(false);
    }
  }, [isDispatcher]);

  useEffect(() => {
    void loadTechnicians();
  }, [loadTechnicians]);

  const dateRangeValidationError =
    scheduledFrom && scheduledTo && scheduledFrom > scheduledTo
      ? 'Scheduled From cannot be after Scheduled To.'
      : null;

  const hasActiveFilters = Boolean(
    searchInput.trim() ||
      statusFilter ||
      priorityFilter ||
      technicianIdFilter ||
      scheduledFrom ||
      scheduledTo ||
      includeArchived ||
      sortBy !== 'scheduledStartAt' ||
      sortOrder !== 'asc',
  );

  const loadJobs = useCallback(async () => {
    if (dateRangeValidationError) {
      setErrorMessage(dateRangeValidationError);
      setIsLoading(false);
      return;
    }

    activeAbortRef.current?.abort();
    const controller = new AbortController();
    activeAbortRef.current = controller;
    const requestId = ++requestIdRef.current;

    setIsLoading(true);
    setErrorMessage(null);

    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: '10',
        sortBy,
        sortOrder,
      });

      if (isDispatcher && includeArchived) {
        params.set('includeArchived', 'true');
      }
      if (debouncedQuery) params.set('search', debouncedQuery);
      if (statusFilter) params.set('status', statusFilter);
      if (priorityFilter) params.set('priority', priorityFilter);
      if (technicianIdFilter) params.set('technicianId', technicianIdFilter);
      if (scheduledFrom) params.set('scheduledDateFrom', scheduledFrom);
      if (scheduledTo) params.set('scheduledDateTo', scheduledTo);

      const response = await fetch(`/api/jobs?${params.toString()}`, {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });

      const payload = (await response.json().catch(() => null)) as unknown;
      if (requestId !== requestIdRef.current) return;

      if (!response.ok) {
        setErrorMessage(
          extractErrorMessage(payload, 'Unable to load service jobs.'),
        );
        return;
      }

      const data = payload as PaginatedJobsResponse;
      setJobsData(data);

      setSelectedJobsMap((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const item of data.data) {
          if (next[item.id]) {
            if (!isJobBulkEligible(item)) {
              delete next[item.id];
              changed = true;
            } else {
              next[item.id] = item;
              changed = true;
            }
          }
        }
        return changed ? next : prev;
      });
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setErrorMessage('Network error while loading jobs.');
      }
    } finally {
      if (requestId === requestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, [
    dateRangeValidationError,
    debouncedQuery,
    includeArchived,
    isDispatcher,
    page,
    priorityFilter,
    scheduledFrom,
    scheduledTo,
    sortBy,
    sortOrder,
    statusFilter,
    technicianIdFilter,
  ]);

  useEffect(() => {
    void loadJobs();
    return () => {
      activeAbortRef.current?.abort();
    };
  }, [loadJobs]);

  const executeArchiveToggle = async (
    job: JobRecord,
    action: 'archive' | 'restore',
  ) => {
    setActionError(null);
    setBusyJobId(job.id);
    try {
      const response = await fetch(`/api/jobs/${job.id}/${action}`, {
        method: 'POST',
      });
      const payload = (await response.json().catch(() => null)) as unknown;
      if (!response.ok) {
        setActionError(
          extractErrorMessage(payload, `Unable to ${action} job.`),
        );
        setConfirmArchiveJob(null);
        return;
      }

      if (action === 'archive') {
        setSelectedJobsMap((prev) => {
          if (!prev[job.id]) return prev;
          const next = { ...prev };
          delete next[job.id];
          return next;
        });
      }

      notifyLateAlertsChanged();
      setConfirmArchiveJob(null);
      toast.success(
        action === 'archive'
          ? `Archived ${job.customerName}.`
          : `Restored ${job.customerName}.`,
      );
      await loadJobs();
    } catch {
      setActionError(`Network error while attempting to ${action} job.`);
      setConfirmArchiveJob(null);
    } finally {
      setBusyJobId(null);
    }
  };

  const handleClearAllFilters = () => {
    setSearchInput('');
    setDebouncedQuery('');
    setStatusFilter('');
    setPriorityFilter('');
    setTechnicianIdFilter('');
    setScheduledFrom('');
    setScheduledTo('');
    setSortBy('scheduledStartAt');
    setSortOrder('asc');
    setIncludeArchived(false);
    setPage(1);
    setErrorMessage(null);
  };

  const jobs = useMemo(() => jobsData?.data ?? [], [jobsData?.data]);
  const total = jobsData?.meta.total ?? 0;
  const totalPages = jobsData?.meta.totalPages ?? 0;

  const selectedJobsList = useMemo(
    () => Object.values(selectedJobsMap),
    [selectedJobsMap],
  );
  const selectedCount = selectedJobsList.length;

  const visibleEligibleJobs = useMemo(
    () => jobs.filter(isJobBulkEligible),
    [jobs],
  );

  const allVisibleEligibleSelected =
    visibleEligibleJobs.length > 0 &&
    visibleEligibleJobs.every((job) => Boolean(selectedJobsMap[job.id]));

  const toggleJobSelection = (job: JobRecord) => {
    if (!isJobBulkEligible(job)) return;
    setBulkSubmitError(null);
    setSelectedJobsMap((prev) => {
      if (prev[job.id]) {
        const next = { ...prev };
        delete next[job.id];
        return next;
      }
      if (Object.keys(prev).length >= MAX_BULK_SELECTION) {
        setBulkSubmitError(
          `Maximum ${MAX_BULK_SELECTION} jobs can be selected per bulk assignment batch.`,
        );
        return prev;
      }
      return { ...prev, [job.id]: job };
    });
  };

  const handleToggleSelectAllVisible = () => {
    setBulkSubmitError(null);
    if (allVisibleEligibleSelected) {
      setSelectedJobsMap((prev) => {
        const next = { ...prev };
        for (const job of visibleEligibleJobs) {
          delete next[job.id];
        }
        return next;
      });
      return;
    }

    setSelectedJobsMap((prev) => {
      const next = { ...prev };
      let added = 0;
      let limitHit = false;
      for (const job of visibleEligibleJobs) {
        if (next[job.id]) continue;
        if (Object.keys(next).length >= MAX_BULK_SELECTION) {
          limitHit = true;
          break;
        }
        next[job.id] = job;
        added += 1;
      }
      if (limitHit && added === 0) {
        setBulkSubmitError(
          `Selection cap of ${MAX_BULK_SELECTION} jobs already reached.`,
        );
      } else if (limitHit) {
        setBulkSubmitError(
          `Added ${added} jobs up to the ${MAX_BULK_SELECTION}-job batch cap.`,
        );
      }
      return next;
    });
  };

  const selectedBulkTechName = useMemo(
    () => technicians.find((t) => t.id === bulkTechId)?.name ?? '',
    [technicians, bulkTechId],
  );

  const handleConfirmBulkAssign = async () => {
    if (!bulkTechId || selectedCount === 0) return;
    setIsBulkSubmitting(true);
    setBulkSubmitError(null);

    const namesSnapshot: Record<string, string> = {};
    for (const job of selectedJobsList) {
      namesSnapshot[job.id] = job.customerName;
    }

    try {
      const response = await fetch('/api/jobs/bulk-assign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobIds: selectedJobsList.map((j) => j.id),
          technicianId: bulkTechId,
        }),
      });
      const payload = (await response.json().catch(() => null)) as unknown;

      if (!response.ok) {
        setBulkSubmitError(
          extractErrorMessage(
            payload,
            'Bulk assignment request could not be processed.',
          ),
        );
        setShowBulkConfirm(false);
        return;
      }

      const outcome = payload as BulkAssignResponse;
      setOutcomeJobNames(namesSnapshot);
      setBulkOutcome(outcome);
      setShowBulkConfirm(false);

      const succeededIds = new Set(
        outcome.results.filter((r) => r.success).map((r) => r.jobId),
      );
      setSelectedJobsMap((prev) => {
        const next: Record<string, JobRecord> = {};
        for (const [id, job] of Object.entries(prev)) {
          if (!succeededIds.has(id)) next[id] = job;
        }
        return next;
      });

      notifyLateAlertsChanged();
      if (outcome.summary.failed === 0) {
        toast.success(
          `Assigned ${outcome.summary.succeeded} ${outcome.summary.succeeded === 1 ? 'job' : 'jobs'} to ${selectedBulkTechName}.`,
        );
      } else {
        toast.warning(
          `Bulk assign finished: ${outcome.summary.succeeded} succeeded, ${outcome.summary.failed} failed.`,
        );
      }
      await loadJobs();
    } catch {
      setBulkSubmitError('Network error while executing bulk assignment.');
      setShowBulkConfirm(false);
    } finally {
      setIsBulkSubmitting(false);
    }
  };

  const activeFilterChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; clear: () => void }> = [];
    if (debouncedQuery) {
      chips.push({
        key: 'q',
        label: `Search: "${debouncedQuery}"`,
        clear: () => {
          setSearchInput('');
          setDebouncedQuery('');
          setPage(1);
        },
      });
    }
    if (statusFilter) {
      chips.push({
        key: 'status',
        label: `Status: ${STATUS_OPTIONS.find((s) => s.value === statusFilter)?.label ?? statusFilter}`,
        clear: () => {
          setStatusFilter('');
          setPage(1);
        },
      });
    }
    if (priorityFilter) {
      chips.push({
        key: 'priority',
        label: `Priority: ${priorityFilter}`,
        clear: () => {
          setPriorityFilter('');
          setPage(1);
        },
      });
    }
    if (technicianIdFilter) {
      const name =
        technicians.find((t) => t.id === technicianIdFilter)?.name ??
        'Technician';
      chips.push({
        key: 'tech',
        label: `Technician: ${name}`,
        clear: () => {
          setTechnicianIdFilter('');
          setPage(1);
        },
      });
    }
    if (scheduledFrom) {
      chips.push({
        key: 'from',
        label: `From: ${scheduledFrom}`,
        clear: () => {
          setScheduledFrom('');
          setPage(1);
        },
      });
    }
    if (scheduledTo) {
      chips.push({
        key: 'to',
        label: `To: ${scheduledTo}`,
        clear: () => {
          setScheduledTo('');
          setPage(1);
        },
      });
    }
    if (includeArchived) {
      chips.push({
        key: 'arch',
        label: 'Including archived',
        clear: () => {
          setIncludeArchived(false);
          setPage(1);
        },
      });
    }
    return chips;
  }, [
    debouncedQuery,
    includeArchived,
    priorityFilter,
    scheduledFrom,
    scheduledTo,
    statusFilter,
    technicianIdFilter,
    technicians,
  ]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0B1D3A]">
            {initialBulkMode ? 'Bulk Dispatch' : 'All Jobs'}
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            {initialBulkMode
              ? `Select active service jobs to assign a technician across schedules in ${businessTimezone}.`
              : `Filter, schedule, and export active dispatch work (${businessTimezone}).`}
          </p>
        </div>

        {isDispatcher ? (
          <div className="flex flex-wrap items-center gap-2">
            {!initialBulkMode ? (
              <Link
                href="/bulk-dispatch"
                className="fsd-interactive-btn inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#DCE6F5] bg-white px-3.5 text-sm font-semibold text-[#0B1D3A] hover:border-[#B6C8E2] hover:bg-[#F5F8FD]"
              >
                <Layers className="h-4 w-4 text-[#475569]" aria-hidden="true" />
                <span>Bulk Dispatch</span>
              </Link>
            ) : null}
            <Link
              href="/jobs/new"
              className="fsd-interactive-btn inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 text-sm font-semibold text-white shadow-xs hover:bg-[#1E40AF]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Create Job</span>
            </Link>
          </div>
        ) : null}
      </div>

      {/* Filter Toolbar (now immediately above queue table without CSV pushdown) */}
      <section
        aria-label="Search and filter jobs"
        className="fsd-surface space-y-3.5 p-4 sm:p-5"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <label
              htmlFor="jobs-search"
              className="block whitespace-nowrap text-xs font-semibold text-[#334155]"
            >
              Search jobs
            </label>
            <div className="relative mt-1.5">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                aria-hidden="true"
              />
              <Input
                id="jobs-search"
                type="search"
                aria-label="Search jobs"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Customer, site address, work scope, or UUID…"
                className="pl-9"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="jobs-status"
              className="block whitespace-nowrap text-xs font-semibold text-[#334155]"
            >
              Status
            </label>
            <Select
              id="jobs-status"
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => {
                setPage(1);
                setStatusFilter(e.target.value as '' | JobStatus);
              }}
              wrapperClassName="mt-1.5"
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <label
              htmlFor="jobs-priority"
              className="block whitespace-nowrap text-xs font-semibold text-[#334155]"
            >
              Priority
            </label>
            <Select
              id="jobs-priority"
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(e) => {
                setPage(1);
                setPriorityFilter(e.target.value as '' | JobPriority);
              }}
              wrapperClassName="mt-1.5"
            >
              {PRIORITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {isDispatcher ? (
            <div>
              <label
                htmlFor="jobs-technician"
                className="block whitespace-nowrap text-xs font-semibold text-[#334155]"
              >
                Assigned technician
              </label>
              <Select
                id="jobs-technician"
                aria-label="Filter by technician"
                value={technicianIdFilter}
                onChange={(e) => {
                  setPage(1);
                  setTechnicianIdFilter(e.target.value);
                }}
                wrapperClassName="mt-1.5"
              >
                <option value="">All technicians</option>
                {technicians.map((tech) => (
                  <option key={tech.id} value={tech.id}>
                    {tech.name}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}

          <div>
            <label
              htmlFor="jobs-from"
              className="block whitespace-nowrap text-xs font-semibold text-[#334155]"
            >
              From date
            </label>
            <Input
              id="jobs-from"
              aria-label="Scheduled from"
              type="date"
              value={scheduledFrom}
              onChange={(e) => {
                setPage(1);
                setScheduledFrom(e.target.value);
              }}
              className="mt-1.5"
            />
          </div>

          <div>
            <label
              htmlFor="jobs-to"
              className="block whitespace-nowrap text-xs font-semibold text-[#334155]"
            >
              To date
            </label>
            <Input
              id="jobs-to"
              aria-label="Scheduled to"
              type="date"
              value={scheduledTo}
              onChange={(e) => {
                setPage(1);
                setScheduledTo(e.target.value);
              }}
              className="mt-1.5"
            />
          </div>

          <div>
            <label
              htmlFor="jobs-sort-by"
              className="block whitespace-nowrap text-xs font-semibold text-[#334155]"
            >
              Sort by
            </label>
            <Select
              id="jobs-sort-by"
              aria-label="Sort by"
              value={sortBy}
              onChange={(e) => {
                setPage(1);
                setSortBy(e.target.value as JobSortField);
              }}
              wrapperClassName="mt-1.5"
            >
              {SORT_BY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <label
              htmlFor="jobs-sort-order"
              className="block whitespace-nowrap text-xs font-semibold text-[#334155]"
            >
              Direction
            </label>
            <Select
              id="jobs-sort-order"
              aria-label="Sort direction"
              value={sortOrder}
              onChange={(e) => {
                setPage(1);
                setSortOrder(e.target.value as SortOrder);
              }}
              wrapperClassName="mt-1.5"
            >
              <option value="asc">Ascending</option>
              <option value="desc">Descending</option>
            </Select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#DCE6F5] pt-3">
          <div className="flex flex-wrap items-center gap-2">
            {isDispatcher ? (
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#DCE6F5] bg-[#F5F8FD] px-3 py-1.5 text-xs font-semibold text-[#334155] select-none hover:bg-[#E8EFFA]">
                <input
                  type="checkbox"
                  checked={includeArchived}
                  onChange={(e) => {
                    setPage(1);
                    setIncludeArchived(e.target.checked);
                  }}
                  className="h-4 w-4 rounded border-[#CBD5E1] text-[#1D4ED8] focus:ring-[#1D4ED8]"
                />
                <span>Include archived</span>
              </label>
            ) : null}

            {activeFilterChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={chip.clear}
                className="inline-flex items-center gap-1 rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-1 text-xs font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE]"
              >
                <span>{chip.label}</span>
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            ))}
          </div>

          <Button
            variant="secondary"
            size="xs"
            disabled={!hasActiveFilters}
            onClick={handleClearAllFilters}
          >
            <FilterX className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear all filters</span>
          </Button>
        </div>
      </section>

      {/* Bulk Assignment Control Bar */}
      {isDispatcher &&
      (initialBulkMode ||
        selectedCount > 0 ||
        bulkOutcome !== null ||
        bulkSubmitError !== null) ? (
        <section
          aria-label="Bulk technician assignment"
          data-testid="bulk-dispatch-bar"
          className="space-y-3 rounded-2xl border border-[#BFDBFE] bg-[#EFF6FF]/65 p-4 sm:p-5"
        >
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-[#0B1D3A]">
                  Bulk Technician Assignment
                </h2>
                <span
                  data-testid="bulk-selection-count"
                  className="tabular-nums rounded-full bg-[#1D4ED8] px-2.5 py-0.5 font-mono text-xs font-semibold text-white"
                >
                  {selectedCount} / {MAX_BULK_SELECTION} selected
                </span>
              </div>
              <p className="mt-1 text-xs text-[#475569]">
                Select eligible active jobs below (completed and archived jobs
                cannot be bulk assigned).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {techLoadError ? (
                <div className="flex items-center gap-2 rounded-lg border border-[#FECACA] bg-white px-2.5 py-1.5 text-xs text-[#B91C1C]">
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
                <div className="min-w-[220px]">
                  <Select
                    aria-label="Select technician for bulk assignment"
                    value={bulkTechId}
                    disabled={isLoadingTechs || isBulkSubmitting}
                    onChange={(e) => {
                      setBulkTechId(e.target.value);
                      setBulkSubmitError(null);
                    }}
                    className="h-9 text-xs"
                  >
                    <option value="">
                      {isLoadingTechs
                        ? 'Loading technicians…'
                        : 'Choose active technician…'}
                    </option>
                    {technicians.map((tech) => (
                      <option key={tech.id} value={tech.id}>
                        {tech.name}
                      </option>
                    ))}
                  </Select>
                </div>
              )}

              <Button
                variant="primary"
                size="sm"
                disabled={isBulkSubmitting || selectedCount === 0 || !bulkTechId}
                onClick={() => {
                  setBulkSubmitError(null);
                  setShowBulkConfirm(true);
                }}
                className="h-9"
              >
                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Bulk Assign Selected</span>
              </Button>

              {selectedCount > 0 ? (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={isBulkSubmitting}
                  onClick={() => {
                    setSelectedJobsMap({});
                    setBulkSubmitError(null);
                    setShowBulkConfirm(false);
                  }}
                  className="h-9"
                >
                  Clear selection
                </Button>
              ) : null}
            </div>
          </div>

          {bulkSubmitError ? (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-semibold text-[#B91C1C]"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{bulkSubmitError}</span>
            </div>
          ) : null}

          {bulkOutcome ? (
            <div
              data-testid="bulk-assign-results"
              className="space-y-3 rounded-xl border border-[#DCE6F5] bg-white p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-bold text-[#0B1D3A]">
                    Bulk Assignment Results:
                  </span>
                  <span className="tabular-nums rounded-md bg-[#F5F8FD] px-2 py-0.5 font-semibold text-[#334155]">
                    Total {bulkOutcome.summary.total}
                  </span>
                  <span className="tabular-nums rounded-md bg-[#DCFCE7] px-2 py-0.5 font-semibold text-[#15803D]">
                    Succeeded {bulkOutcome.summary.succeeded}
                  </span>
                  <span className="tabular-nums rounded-md bg-[#FEE2E2] px-2 py-0.5 font-semibold text-[#B91C1C]">
                    Failed {bulkOutcome.summary.failed}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setBulkOutcome(null)}
                  className="text-xs font-semibold text-[#64748B] hover:text-[#0B1D3A]"
                >
                  Dismiss results
                </button>
              </div>

              <ul className="divide-y divide-[#E8EFFA] text-xs">
                {bulkOutcome.results.map((item) => (
                  <li
                    key={item.jobId}
                    data-testid={`bulk-result-${item.jobId}`}
                    className="flex flex-col gap-1 py-2 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 rounded border px-2 py-0.5 font-semibold',
                          item.success
                            ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'
                            : 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]',
                        )}
                      >
                        {item.success ? (
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <AlertCircle className="h-3 w-3" aria-hidden="true" />
                        )}
                        {item.success ? 'Succeeded' : item.code || 'Failed'}
                      </span>
                      <Link
                        href={`/jobs/${item.jobId}`}
                        className="font-mono font-semibold text-[#1D4ED8] hover:underline"
                      >
                        {shortJobRef(item.jobId)}
                      </Link>
                      {outcomeJobNames[item.jobId] ? (
                        <span className="font-semibold text-[#0B1D3A]">
                          {outcomeJobNames[item.jobId]}
                        </span>
                      ) : null}
                    </div>
                    <span
                      className={
                        item.success ? 'text-[#15803D]' : 'text-[#B91C1C]'
                      }
                    >
                      {item.message}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}

      {actionError ? (
        <div
          role="alert"
          className="fsd-surface flex items-center gap-2 border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      ) : null}

      {/* Jobs Listing */}
      {isLoading && !jobsData ? (
        <div className="fsd-surface space-y-3 p-6" aria-busy="true">
          {[1, 2, 3, 4].map((n) => (
            <Skeleton key={n} className="h-14 w-full rounded-xl" />
          ))}
        </div>
      ) : errorMessage ? (
        <div
          role="alert"
          className="fsd-surface border-[#FECACA] bg-[#FEF2F2] p-6 text-sm text-[#B91C1C]"
        >
          <p className="font-semibold">{errorMessage}</p>
          {!dateRangeValidationError ? (
            <Button
              variant="dangerOutline"
              size="sm"
              onClick={() => void loadJobs()}
              className="mt-3 bg-white"
            >
              Retry
            </Button>
          ) : null}
        </div>
      ) : jobs.length === 0 ? (
        <div className="fsd-surface flex flex-col items-center p-10 text-center">
          {hasActiveFilters ? <EmptyFilterIllustration /> : <NoJobsIllustration />}
          <p className="mt-4 font-display text-base font-bold text-[#0B1D3A]">
            No jobs found
          </p>
          <p className="mt-1 max-w-md text-sm text-[#475569]">
            {hasActiveFilters
              ? 'No jobs match your active search or filter criteria.'
              : isDispatcher
                ? 'No active jobs in the queue. Create a new job or enable "Include archived".'
                : 'You do not have any jobs assigned yet.'}
          </p>
          {hasActiveFilters ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={handleClearAllFilters}
              className="mt-4"
            >
              Clear all filters
            </Button>
          ) : isDispatcher ? (
            <Link
              href="/jobs/new"
              className="fsd-interactive-btn mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Create Job</span>
            </Link>
          ) : null}
        </div>
      ) : (
        <div className="space-y-3">
          {isDispatcher && visibleEligibleJobs.length > 0 ? (
            <div className="flex items-center justify-between rounded-xl border border-[#DCE6F5] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#334155] xl:hidden">
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={allVisibleEligibleSelected}
                  disabled={isBulkSubmitting}
                  onChange={handleToggleSelectAllVisible}
                  className="h-4 w-4 rounded border-[#CBD5E1] text-[#1D4ED8]"
                />
                <span>Select all visible eligible</span>
              </label>
              <span className="tabular-nums text-[#64748B]">
                {total} total
              </span>
            </div>
          ) : null}

          <div className="xl:overflow-hidden xl:rounded-2xl xl:border xl:border-[#DCE6F5] xl:bg-white">
            <div className="xl:overflow-x-auto">
              <table className="block w-full text-sm xl:table xl:divide-y xl:divide-[#E8EFFA]">
                <thead className="hidden bg-[#F5F8FD] text-left text-xs font-semibold text-[#475569] xl:table-header-group">
                  <tr>
                    {isDispatcher ? (
                      <th className="w-10 px-2.5 py-3">
                        <input
                          type="checkbox"
                          aria-label="Select all visible eligible jobs"
                          checked={allVisibleEligibleSelected}
                          disabled={
                            visibleEligibleJobs.length === 0 || isBulkSubmitting
                          }
                          onChange={handleToggleSelectAllVisible}
                          className="h-4 w-4 rounded border-[#CBD5E1] text-[#1D4ED8] focus:ring-[#1D4ED8] disabled:opacity-40"
                        />
                      </th>
                    ) : null}
                    <th className="px-2.5 py-3">Customer & Ref</th>
                    <th className="px-2.5 py-3">Scheduled</th>
                    <th className="px-2.5 py-3">Priority</th>
                    <th className="px-2.5 py-3">Status</th>
                    <th className="px-2.5 py-3">Technicians</th>
                    <th className="px-3 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="block space-y-3 xl:table-row-group xl:space-y-0 xl:divide-y xl:divide-[#E8EFFA]">
                  {jobs.map((job) => {
                    const isBusy = busyJobId === job.id;
                    const isArchived = job.archivedAt !== null;
                    const canEdit = isDispatcher && !isArchived;
                    const eligible = isJobBulkEligible(job);
                    const isSelected = Boolean(selectedJobsMap[job.id]);

                    return (
                      <tr
                        key={job.id}
                        className={cn(
                          'block rounded-2xl border border-[#DCE6F5] bg-white p-4 transition-colors xl:table-row xl:rounded-none xl:border-0 xl:p-0',
                          isSelected
                            ? 'border-[#1D4ED8] bg-[#EFF6FF]/60'
                            : isArchived
                              ? 'bg-[#F5F8FD]'
                              : 'xl:hover:bg-[#F5F8FD]',
                        )}
                      >
                        {isDispatcher ? (
                          <td className="mb-2 block xl:mb-0 xl:table-cell xl:px-2.5 xl:py-3 xl:align-middle">
                            {eligible ? (
                              <label className="inline-flex items-center gap-2 xl:block">
                                <input
                                  type="checkbox"
                                  aria-label={`Select job ${shortJobRef(job.id)} ${job.customerName}`}
                                  checked={isSelected}
                                  disabled={isBulkSubmitting}
                                  onChange={() => toggleJobSelection(job)}
                                  className="h-4 w-4 rounded border-[#CBD5E1] text-[#1D4ED8] focus:ring-[#1D4ED8]"
                                />
                                <span className="font-mono text-xs font-semibold text-[#475569] xl:hidden">
                                  {shortJobRef(job.id)}
                                </span>
                              </label>
                            ) : (
                              <span
                                title="Archived and completed jobs cannot be bulk assigned"
                                className="text-xs text-[#CBD5E1]"
                              >
                                —
                              </span>
                            )}
                          </td>
                        ) : null}

                        <td className="block xl:max-w-[220px] xl:table-cell xl:px-2.5 xl:py-3 xl:align-top">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              title={job.id}
                              className={cn(
                                'font-mono text-[11px] font-semibold text-[#64748B]',
                                isDispatcher && eligible && 'hidden xl:inline',
                              )}
                            >
                              {shortJobRef(job.id)}
                            </span>
                            {isArchived ? (
                              <span className="rounded-md border border-[#DCE6F5] bg-[#E8EFFA] px-2 py-0.5 text-[11px] font-semibold text-[#0B1D3A]">
                                Archived
                              </span>
                            ) : null}
                          </div>
                          <div
                            title={job.customerName}
                            className="overflow-wrap-anywhere mt-0.5 font-semibold text-[#0B1D3A] xl:line-clamp-2"
                          >
                            {job.customerName}
                          </div>
                          <div
                            title={job.siteAddress}
                            className="overflow-wrap-anywhere text-xs text-[#64748B] xl:line-clamp-2"
                          >
                            {job.siteAddress}
                          </div>
                        </td>

                        <td className="mt-2 block whitespace-nowrap xl:mt-0 xl:table-cell xl:px-2.5 xl:py-3 xl:align-top">
                          <div className="tabular-nums text-xs font-semibold text-[#0B1D3A]">
                            {formatDateTimeInBusinessTz(
                              job.scheduledStartAt,
                              businessTimezone,
                            )}
                          </div>
                          <div className="tabular-nums mt-0.5 font-mono text-[11px] text-[#64748B]">
                            {job.estimatedDurationMinutes} min
                          </div>
                        </td>

                        <td className="mt-2 inline-block whitespace-nowrap pr-2 align-middle xl:mt-0 xl:table-cell xl:px-2.5 xl:py-3">
                          <PriorityBadge priority={job.priority} />
                        </td>

                        <td className="mt-2 inline-block whitespace-nowrap align-middle xl:mt-0 xl:table-cell xl:px-2.5 xl:py-3">
                          <StatusBadge status={job.status} />
                        </td>

                        <td className="mt-2.5 block xl:mt-0 xl:max-w-[165px] xl:table-cell xl:px-2.5 xl:py-3 xl:align-middle">
                          {job.assignedTechnicians.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5">
                              {job.assignedTechnicians.map((tech) => {
                                const visual = getTechnicianProfileVisual(
                                  tech.name,
                                );
                                return (
                                  <span
                                    key={tech.assignmentId || tech.id}
                                    className="inline-flex items-center gap-1.5 rounded-full border border-[#DCE6F5] bg-[#F5F8FD] py-0.5 pl-1 pr-2 text-xs font-medium text-[#0B1D3A]"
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
                                    <span className="truncate">{tech.name}</span>
                                  </span>
                                );
                              })}
                            </div>
                          ) : (
                            <span className="text-xs text-[#64748B]">
                              Unassigned
                            </span>
                          )}
                        </td>

                        <td className="mt-3 block border-t border-[#DCE6F5] pt-3 align-middle xl:mt-0 xl:table-cell xl:border-0 xl:px-3 xl:py-3 xl:text-right">
                          <div className="flex flex-wrap items-center gap-1.5 xl:inline-flex xl:justify-end">
                            <Link
                              href={`/jobs/${job.id}`}
                              className="inline-flex h-7 items-center rounded-md border border-[#DCE6F5] bg-white px-2 text-xs font-semibold text-[#0B1D3A] hover:border-[#B6C8E2] hover:bg-[#F5F8FD]"
                            >
                              View
                            </Link>
                            {isDispatcher &&
                            !isArchived &&
                            job.status !== 'COMPLETED' ? (
                              <Button
                                variant="subtle"
                                size="xs"
                                onClick={() => setManagingJob(job)}
                                className="px-2"
                              >
                                Assign
                              </Button>
                            ) : null}
                            {canEdit ? (
                              <Link
                                href={`/jobs/${job.id}/edit`}
                                className="inline-flex h-7 items-center rounded-md border border-[#DCE6F5] bg-white px-2 text-xs font-semibold text-[#0B1D3A] hover:border-[#B6C8E2] hover:bg-[#F5F8FD]"
                              >
                                Edit
                              </Link>
                            ) : null}
                            {isDispatcher && !isArchived ? (
                              <Button
                                variant="warning"
                                size="xs"
                                disabled={isBusy}
                                onClick={() =>
                                  setConfirmArchiveJob({ job, action: 'archive' })
                                }
                                className="px-2"
                              >
                                {isBusy ? '…' : 'Archive'}
                              </Button>
                            ) : null}
                            {isDispatcher && isArchived ? (
                              <Button
                                variant="successOutline"
                                size="xs"
                                disabled={isBusy}
                                onClick={() =>
                                  setConfirmArchiveJob({ job, action: 'restore' })
                                }
                                className="px-2"
                              >
                                {isBusy ? '…' : 'Restore'}
                              </Button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pagination Footer */}
          <div className="fsd-surface flex flex-col gap-2 bg-[#F5F8FD] px-4 py-3 text-xs text-[#475569] sm:flex-row sm:items-center sm:justify-between">
            <div className="tabular-nums">
              Total matches:{' '}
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

      {/* Daily Dispatch Export Control anchored cleanly beneath queue */}
      {isDispatcher ? (
        <DailyCsvExportControl
          defaultDate={defaultExportDate || fallbackExportDate}
          businessTimezone={businessTimezone}
          compact
        />
      ) : null}

      {/* Bulk Assignment Confirmation Dialog */}
      <ModalDialog
        open={showBulkConfirm}
        onOpenChange={(open) => {
          if (!open && !isBulkSubmitting) setShowBulkConfirm(false);
        }}
        ariaLabel="Confirm bulk technician assignment"
        title="Confirm bulk technician assignment"
        maxWidthClassName="max-w-lg"
      >
        <div className="p-6">
          <h2 className="text-lg font-bold text-[#0B1D3A]">
            Confirm Bulk Assignment
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">
            Assign{' '}
            <span className="font-semibold text-[#0B1D3A]">
              {selectedCount} job{selectedCount === 1 ? '' : 's'}
            </span>{' '}
            to{' '}
            <span className="font-semibold text-[#0B1D3A]">
              {selectedBulkTechName}
            </span>
            ? Each job is checked independently against existing schedules;
            conflicts or ineligible jobs report individually without rolling
            back successful assignments.
          </p>

          <ul className="mt-4 max-h-56 divide-y divide-[#E8EFFA] overflow-y-auto rounded-xl border border-[#DCE6F5] bg-[#F5F8FD] px-3 text-xs">
            {selectedJobsList.map((job) => (
              <li
                key={job.id}
                className="flex items-center justify-between gap-2 py-2.5"
              >
                <div className="min-w-0">
                  <span className="font-mono font-semibold text-[#475569]">
                    {shortJobRef(job.id)}
                  </span>{' '}
                  <span className="font-semibold text-[#0B1D3A]">
                    {job.customerName}
                  </span>
                </div>
                <span className="tabular-nums shrink-0 text-[#64748B]">
                  {formatDateTimeInBusinessTz(
                    job.scheduledStartAt,
                    businessTimezone,
                  )}
                </span>
              </li>
            ))}
          </ul>

          <div className="mt-5 flex justify-end gap-2.5 border-t border-[#DCE6F5] pt-4">
            <Button
              variant="secondary"
              size="md"
              disabled={isBulkSubmitting}
              onClick={() => setShowBulkConfirm(false)}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="md"
              disabled={isBulkSubmitting}
              onClick={() => void handleConfirmBulkAssign()}
            >
              {isBulkSubmitting ? 'Assigning…' : 'Confirm Bulk Assignment'}
            </Button>
          </div>
        </div>
      </ModalDialog>

      {/* Archive / Restore Confirmation Dialog */}
      <ConfirmActionDialog
        open={confirmArchiveJob !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmArchiveJob(null);
        }}
        title={
          confirmArchiveJob?.action === 'archive'
            ? 'Archive Service Job'
            : 'Restore Service Job'
        }
        description={
          confirmArchiveJob?.action === 'archive'
            ? `Archiving "${confirmArchiveJob.job.customerName}" removes it from active dispatch queues, KPIs, and running-late alerts until restored.`
            : `Restoring "${confirmArchiveJob?.job.customerName ?? ''}" returns it to active dispatch queues and KPI counts.`
        }
        confirmLabel={
          confirmArchiveJob?.action === 'archive'
            ? 'Confirm Archive'
            : 'Confirm Restore'
        }
        tone={confirmArchiveJob?.action === 'archive' ? 'warning' : 'success'}
        isBusy={
          confirmArchiveJob !== null && busyJobId === confirmArchiveJob.job.id
        }
        onConfirm={() => {
          if (confirmArchiveJob) {
            void executeArchiveToggle(
              confirmArchiveJob.job,
              confirmArchiveJob.action,
            );
          }
        }}
      />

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
            setSelectedJobsMap((prev) => {
              if (!prev[updatedJob.id]) return prev;
              if (!isJobBulkEligible(updatedJob)) {
                const next = { ...prev };
                delete next[updatedJob.id];
                return next;
              }
              return { ...prev, [updatedJob.id]: updatedJob };
            });
            notifyLateAlertsChanged();
          }}
        />
      ) : null}
    </div>
  );
}
