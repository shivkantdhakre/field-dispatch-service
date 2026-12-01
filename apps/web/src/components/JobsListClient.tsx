'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { notifyLateAlertsChanged } from '@/lib/alerts-events';
import { formatDateTimeInBusinessTz } from '@/lib/datetime';
import type {
  ActiveTechnicianSummary,
  ApiErrorBody,
  BulkAssignResponse,
  JobPriority,
  JobRecord,
  JobSortField,
  JobStatus,
  PaginatedJobsResponse,
  SortOrder,
  UserRole,
} from '@/lib/types';
import { AssignmentModal } from './AssignmentModal';
import { extractErrorMessage } from './ConflictAlert';
import { DailyCsvExportControl } from './DailyCsvExportControl';
import { PriorityBadge, StatusBadge, shortJobRef } from './JobBadges';

interface JobsListClientProps {
  role: UserRole;
  businessTimezone: string;
  initialBulkMode?: boolean;
}

const DEFAULT_PAGE_SIZE = 10;
const MAX_BULK_SELECTION = 50;

const JOB_STATUS_OPTIONS: Array<{ value: JobStatus; label: string }> = [
  { value: 'UNASSIGNED', label: 'Unassigned' },
  { value: 'ASSIGNED', label: 'Assigned' },
  { value: 'EN_ROUTE', label: 'En Route' },
  { value: 'ON_SITE', label: 'On Site' },
  { value: 'COMPLETED', label: 'Completed' },
];

const JOB_PRIORITY_OPTIONS: Array<{ value: JobPriority; label: string }> = [
  { value: 'LOW', label: 'Low' },
  { value: 'NORMAL', label: 'Normal' },
  { value: 'HIGH', label: 'High' },
  { value: 'URGENT', label: 'Urgent' },
];

const SORT_FIELD_OPTIONS: Array<{ value: JobSortField; label: string }> = [
  { value: 'scheduledStartAt', label: 'Scheduled Start' },
  { value: 'customerName', label: 'Customer Name' },
  { value: 'createdAt', label: 'Created At' },
  { value: 'updatedAt', label: 'Updated At' },
];

function isJobBulkEligible(job: JobRecord): boolean {
  return job.archivedAt === null && job.status !== 'COMPLETED';
}

export function JobsListClient({
  role,
  businessTimezone,
  initialBulkMode = false,
}: JobsListClientProps) {
  const isDispatcher = role === 'DISPATCHER';

  // Pagination & query filter/sort state
  const [page, setPage] = useState(1);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | JobStatus>('');
  const [priorityFilter, setPriorityFilter] = useState<'' | JobPriority>('');
  const [technicianFilter, setTechnicianFilter] = useState('');
  const [scheduledDateFrom, setScheduledDateFrom] = useState('');
  const [scheduledDateTo, setScheduledDateTo] = useState('');
  const [sortBy, setSortBy] = useState<JobSortField>('scheduledStartAt');
  const [sortOrder, setSortOrder] = useState<SortOrder>('asc');

  // Jobs list data & request status
  const [jobsData, setJobsData] = useState<PaginatedJobsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busyJobId, setBusyJobId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [managingJob, setManagingJob] = useState<JobRecord | null>(null);

  // Technicians directory for filter + bulk dispatch selector
  const [technicians, setTechnicians] = useState<ActiveTechnicianSummary[]>([]);
  const [isLoadingTechs, setIsLoadingTechs] = useState(false);
  const [techLoadError, setTechLoadError] = useState<string | null>(null);

  // Bulk selection & outcome state
  const [selectedJobsMap, setSelectedJobsMap] = useState<
    Record<string, JobRecord>
  >({});
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null);
  const [bulkTechnicianId, setBulkTechnicianId] = useState('');
  const [showBulkConfirm, setShowBulkConfirm] = useState(false);
  const [isBulkSubmitting, setIsBulkSubmitting] = useState(false);
  const [bulkSubmitError, setBulkSubmitError] = useState<string | null>(null);
  const [bulkOutcome, setBulkOutcome] = useState<BulkAssignResponse | null>(
    null,
  );
  const [outcomeJobNames, setOutcomeJobNames] = useState<
    Record<string, string>
  >({});

  // Request-sequencing guards so stale responses never overwrite newer queries
  const latestRequestIdRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  const dateRangeValidationError =
    scheduledDateFrom &&
    scheduledDateTo &&
    scheduledDateFrom > scheduledDateTo
      ? 'Scheduled "From" date cannot be later than "To" date.'
      : null;

  // Debounce search text (~300 ms) and reset to page 1 when debounced text changes
  useEffect(() => {
    const trimmed = searchInput.trim();
    const timer = setTimeout(() => {
      setDebouncedSearch((prev) => {
        if (prev !== trimmed) {
          setPage(1);
          return trimmed;
        }
        return prev;
      });
    }, 300);

    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadTechnicians = useCallback(async () => {
    if (!isDispatcher) {
      return;
    }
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
  }, [isDispatcher]);

  useEffect(() => {
    void loadTechnicians();
  }, [loadTechnicians]);

  const loadJobs = useCallback(async () => {
    if (dateRangeValidationError) {
      setIsLoading(false);
      setErrorMessage(dateRangeValidationError);
      return;
    }

    const requestId = ++latestRequestIdRef.current;
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsLoading(true);
    setErrorMessage(null);

    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(DEFAULT_PAGE_SIZE),
        sortBy,
        sortOrder,
      });

      if (isDispatcher && includeArchived) {
        params.set('includeArchived', 'true');
      }
      if (debouncedSearch) {
        params.set('search', debouncedSearch);
      }
      if (statusFilter) {
        params.set('status', statusFilter);
      }
      if (priorityFilter) {
        params.set('priority', priorityFilter);
      }
      if (isDispatcher && technicianFilter) {
        params.set('technicianId', technicianFilter);
      }
      if (scheduledDateFrom) {
        params.set('scheduledDateFrom', scheduledDateFrom);
      }
      if (scheduledDateTo) {
        params.set('scheduledDateTo', scheduledDateTo);
      }

      const response = await fetch(`/api/jobs?${params.toString()}`, {
        cache: 'no-store',
        signal: controller.signal,
      });

      if (requestId !== latestRequestIdRef.current) {
        return;
      }

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as ApiErrorBody | null;
        throw new Error(extractErrorMessage(body, 'Failed to load jobs'));
      }

      const data = (await response.json()) as PaginatedJobsResponse;
      if (requestId !== latestRequestIdRef.current) {
        return;
      }

      setJobsData(data);

      // Update any selected jobs present on this page (and drop any that became archived/completed)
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
    } catch (error) {
      if (
        error instanceof Error &&
        error.name === 'AbortError'
      ) {
        return;
      }
      if (requestId !== latestRequestIdRef.current) {
        return;
      }
      setErrorMessage(
        error instanceof Error ? error.message : 'Unable to load jobs',
      );
    } finally {
      if (requestId === latestRequestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, [
    page,
    isDispatcher,
    includeArchived,
    debouncedSearch,
    statusFilter,
    priorityFilter,
    technicianFilter,
    scheduledDateFrom,
    scheduledDateTo,
    sortBy,
    sortOrder,
    dateRangeValidationError,
  ]);

  useEffect(() => {
    void loadJobs();
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [loadJobs]);

  const jobs = useMemo(() => jobsData?.data ?? [], [jobsData]);
  const total = jobsData?.meta.total ?? 0;
  const totalPages = jobsData?.meta.totalPages ?? 0;

  const visibleEligibleJobs = useMemo(
    () => jobs.filter((job) => isJobBulkEligible(job)),
    [jobs],
  );

  const selectedJobsList = useMemo(
    () => Object.values(selectedJobsMap),
    [selectedJobsMap],
  );
  const selectedCount = selectedJobsList.length;

  const allVisibleEligibleSelected =
    visibleEligibleJobs.length > 0 &&
    visibleEligibleJobs.every((job) => Boolean(selectedJobsMap[job.id]));

  const hasActiveFilters =
    searchInput.trim().length > 0 ||
    statusFilter !== '' ||
    priorityFilter !== '' ||
    technicianFilter !== '' ||
    scheduledDateFrom !== '' ||
    scheduledDateTo !== '' ||
    includeArchived ||
    sortBy !== 'scheduledStartAt' ||
    sortOrder !== 'asc';

  function handleClearAllFilters() {
    setSearchInput('');
    setDebouncedSearch('');
    setStatusFilter('');
    setPriorityFilter('');
    setTechnicianFilter('');
    setScheduledDateFrom('');
    setScheduledDateTo('');
    setIncludeArchived(false);
    setSortBy('scheduledStartAt');
    setSortOrder('asc');
    setPage(1);
  }

  function toggleJobSelection(job: JobRecord) {
    if (!isJobBulkEligible(job)) {
      return;
    }
    setSelectionNotice(null);

    setSelectedJobsMap((prev) => {
      if (prev[job.id]) {
        const next = { ...prev };
        delete next[job.id];
        return next;
      }

      if (Object.keys(prev).length >= MAX_BULK_SELECTION) {
        setSelectionNotice(
          `Maximum ${MAX_BULK_SELECTION} jobs can be selected for bulk dispatch.`,
        );
        return prev;
      }

      return {
        ...prev,
        [job.id]: job,
      };
    });
  }

  function handleToggleSelectAllVisible() {
    if (visibleEligibleJobs.length === 0) {
      return;
    }
    setSelectionNotice(null);

    setSelectedJobsMap((prev) => {
      const next = { ...prev };

      if (allVisibleEligibleSelected) {
        for (const job of visibleEligibleJobs) {
          delete next[job.id];
        }
        return next;
      }

      let capped = false;
      for (const job of visibleEligibleJobs) {
        if (next[job.id]) {
          continue;
        }
        if (Object.keys(next).length >= MAX_BULK_SELECTION) {
          capped = true;
          break;
        }
        next[job.id] = job;
      }

      if (capped) {
        setSelectionNotice(
          `Selection capped at ${MAX_BULK_SELECTION} jobs maximum.`,
        );
      }

      return next;
    });
  }

  function handleClearSelection() {
    setSelectedJobsMap({});
    setSelectionNotice(null);
    setShowBulkConfirm(false);
  }

  async function handleConfirmBulkAssign() {
    if (selectedCount === 0 || !bulkTechnicianId || isBulkSubmitting) {
      return;
    }

    setBulkSubmitError(null);
    setBulkOutcome(null);
    setIsBulkSubmitting(true);

    const jobIds = selectedJobsList.map((job) => job.id);
    const nameMap: Record<string, string> = {};
    for (const job of selectedJobsList) {
      nameMap[job.id] = job.customerName;
    }

    try {
      const response = await fetch('/api/jobs/bulk-assign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobIds,
          technicianId: bulkTechnicianId,
        }),
      });

      const body = (await response.json().catch(() => null)) as
        | BulkAssignResponse
        | ApiErrorBody
        | null;

      if (!response.ok) {
        setBulkSubmitError(
          extractErrorMessage(
            body as ApiErrorBody | null,
            'Bulk assignment request could not be processed.',
          ),
        );
        setShowBulkConfirm(false);
        return;
      }

      const outcome = body as BulkAssignResponse;
      setOutcomeJobNames(nameMap);
      setBulkOutcome(outcome);
      setShowBulkConfirm(false);

      // Clear succeeded selections while keeping failed jobs selected for retry
      const failedIds = new Set(
        outcome.results
          .filter((item) => !item.success)
          .map((item) => item.jobId),
      );
      setSelectedJobsMap((prev) => {
        const next: Record<string, JobRecord> = {};
        for (const [id, record] of Object.entries(prev)) {
          if (failedIds.has(id)) {
            next[id] = record;
          }
        }
        return next;
      });

      await loadJobs();
      notifyLateAlertsChanged();
    } catch {
      setBulkSubmitError('Network error while executing bulk assignment.');
      setShowBulkConfirm(false);
    } finally {
      setIsBulkSubmitting(false);
    }
  }

  async function handleArchiveToggle(
    job: JobRecord,
    action: 'archive' | 'restore',
  ) {
    setActionError(null);
    setBusyJobId(job.id);

    try {
      const response = await fetch(`/api/jobs/${job.id}/${action}`, {
        method: 'POST',
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as ApiErrorBody | null;
        throw new Error(
          extractErrorMessage(body, `Failed to ${action} job`),
        );
      }

      if (action === 'archive') {
        setSelectedJobsMap((prev) => {
          if (!prev[job.id]) {
            return prev;
          }
          const next = { ...prev };
          delete next[job.id];
          return next;
        });
      }

      await loadJobs();
      notifyLateAlertsChanged();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : `Failed to ${action} job`,
      );
    } finally {
      setBusyJobId(null);
    }
  }

  const selectedBulkTechName =
    technicians.find((tech) => tech.id === bulkTechnicianId)?.name ?? '';

  const showBulkBar =
    isDispatcher &&
    (initialBulkMode ||
      selectedCount > 0 ||
      bulkOutcome !== null ||
      bulkSubmitError !== null);

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {initialBulkMode
              ? 'Bulk Dispatch'
              : isDispatcher
                ? 'All Jobs'
                : 'My Assigned Jobs'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {initialBulkMode
              ? 'Select up to 50 eligible non-archived, non-completed jobs, choose one active technician, and confirm batch assignment.'
              : isDispatcher
                ? 'Server-filtered, sorted, and paginated dispatch queue with bulk assignment and CSV export.'
                : 'Jobs currently assigned to your account.'}
          </p>
        </div>

        {isDispatcher ? (
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/jobs/new"
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-slate-800"
            >
              Create Job
            </Link>
          </div>
        ) : null}
      </div>

      {/* Daily CSV Export Bar */}
      {isDispatcher ? (
        <section
          aria-label="Daily Dispatch CSV Export"
          className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between"
        >
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Daily Dispatch Sheet
            </h2>
            <p className="text-xs text-slate-500">
              Download non-archived jobs scheduled for a business-local date.
            </p>
          </div>
          <DailyCsvExportControl businessTimezone={businessTimezone} />
        </section>
      ) : null}

      {/* Search, Filters & Sort Toolbar */}
      <section
        aria-label="Search and filter jobs"
        className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <label
              htmlFor="jobs-search-input"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500"
            >
              Search
            </label>
            <input
              id="jobs-search-input"
              type="search"
              aria-label="Search jobs"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Customer, site address, description, or full UUID..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-1 focus:ring-sky-600"
            />
          </div>

          <div>
            <label
              htmlFor="jobs-status-filter"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500"
            >
              Status
            </label>
            <select
              id="jobs-status-filter"
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value as '' | JobStatus);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-1 focus:ring-sky-600"
            >
              <option value="">All statuses</option>
              {JOB_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="jobs-priority-filter"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500"
            >
              Priority
            </label>
            <select
              id="jobs-priority-filter"
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(event) => {
                setPriorityFilter(event.target.value as '' | JobPriority);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-1 focus:ring-sky-600"
            >
              <option value="">All priorities</option>
              {JOB_PRIORITY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {isDispatcher ? (
            <div>
              <label
                htmlFor="jobs-tech-filter"
                className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Assigned Technician
              </label>
              <select
                id="jobs-tech-filter"
                aria-label="Filter by technician"
                value={technicianFilter}
                onChange={(event) => {
                  setTechnicianFilter(event.target.value);
                  setPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-1 focus:ring-sky-600"
              >
                <option value="">All technicians</option>
                {technicians.map((tech) => (
                  <option key={tech.id} value={tech.id}>
                    {tech.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <div>
            <label
              htmlFor="jobs-date-from"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500"
            >
              Scheduled From ({businessTimezone})
            </label>
            <input
              id="jobs-date-from"
              type="date"
              aria-label="Scheduled from date"
              value={scheduledDateFrom}
              onChange={(event) => {
                setScheduledDateFrom(event.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-1 focus:ring-sky-600"
            />
          </div>

          <div>
            <label
              htmlFor="jobs-date-to"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500"
            >
              Scheduled To ({businessTimezone})
            </label>
            <input
              id="jobs-date-to"
              type="date"
              aria-label="Scheduled to date"
              value={scheduledDateTo}
              onChange={(event) => {
                setScheduledDateTo(event.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-1 focus:ring-sky-600"
            />
          </div>

          <div>
            <label
              htmlFor="jobs-sort-by"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500"
            >
              Sort By
            </label>
            <select
              id="jobs-sort-by"
              aria-label="Sort by"
              value={sortBy}
              onChange={(event) => {
                setSortBy(event.target.value as JobSortField);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-1 focus:ring-sky-600"
            >
              {SORT_FIELD_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="jobs-sort-order"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500"
            >
              Direction
            </label>
            <select
              id="jobs-sort-order"
              aria-label="Sort direction"
              value={sortOrder}
              onChange={(event) => {
                setSortOrder(event.target.value as SortOrder);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-1 focus:ring-sky-600"
            >
              <option value="asc">Ascending</option>
              <option value="desc">Descending</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-center gap-3">
            {isDispatcher ? (
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-700">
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
            ) : null}
          </div>

          <button
            type="button"
            onClick={handleClearAllFilters}
            disabled={!hasActiveFilters}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Clear all filters
          </button>
        </div>
      </section>

      {/* Bulk Dispatch Action Bar */}
      {showBulkBar ? (
        <section
          aria-label="Bulk technician assignment"
          data-testid="bulk-dispatch-bar"
          className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/70 p-4 shadow-sm"
        >
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-900">
                  Bulk Technician Assignment
                </h2>
                <span
                  data-testid="bulk-selection-count"
                  className="rounded-full bg-sky-700 px-2.5 py-0.5 text-xs font-semibold text-white tabular-nums"
                >
                  {selectedCount} / {MAX_BULK_SELECTION} selected
                </span>
              </div>
              <p className="text-xs text-slate-600">
                Select eligible active jobs below (archived and completed jobs
                cannot be selected). Each job is scheduled independently.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {techLoadError ? (
                <div className="flex items-center gap-2 text-xs text-rose-700">
                  <span>{techLoadError}</span>
                  <button
                    type="button"
                    onClick={() => void loadTechnicians()}
                    className="rounded border border-rose-300 bg-white px-2 py-1 font-semibold text-rose-800 hover:bg-rose-100"
                  >
                    Retry
                  </button>
                </div>
              ) : (
                <select
                  aria-label="Select technician for bulk assignment"
                  value={bulkTechnicianId}
                  disabled={isLoadingTechs || isBulkSubmitting}
                  onChange={(event) => {
                    setBulkTechnicianId(event.target.value);
                    setBulkSubmitError(null);
                  }}
                  className="min-w-[210px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-1 focus:ring-sky-600 disabled:opacity-60"
                >
                  <option value="">
                    {isLoadingTechs
                      ? 'Loading technicians...'
                      : 'Choose active technician...'}
                  </option>
                  {technicians.map((tech) => (
                    <option key={tech.id} value={tech.id}>
                      {tech.name}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                disabled={
                  selectedCount === 0 || !bulkTechnicianId || isBulkSubmitting
                }
                onClick={() => {
                  setBulkSubmitError(null);
                  setShowBulkConfirm(true);
                }}
                className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isBulkSubmitting ? 'Assigning...' : 'Bulk Assign Selected'}
              </button>

              <button
                type="button"
                disabled={selectedCount === 0 || isBulkSubmitting}
                onClick={handleClearSelection}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Clear selection
              </button>
            </div>
          </div>

          {selectionNotice ? (
            <p
              role="status"
              className="text-xs font-medium text-amber-800"
            >
              {selectionNotice}
            </p>
          ) : null}

          {bulkSubmitError ? (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800"
            >
              {bulkSubmitError}
            </div>
          ) : null}

          {bulkOutcome ? (
            <div
              data-testid="bulk-assign-results"
              className="space-y-3 rounded-lg border border-slate-200 bg-white p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-semibold text-slate-900">
                    Bulk Assignment Results:
                  </span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                    Total {bulkOutcome.summary.total}
                  </span>
                  <span className="rounded bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                    Succeeded {bulkOutcome.summary.succeeded}
                  </span>
                  <span className="rounded bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-800">
                    Failed {bulkOutcome.summary.failed}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setBulkOutcome(null)}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  Dismiss results
                </button>
              </div>

              <ul className="divide-y divide-slate-100 text-xs">
                {bulkOutcome.results.map((item) => (
                  <li
                    key={item.jobId}
                    data-testid={`bulk-result-${item.jobId}`}
                    className="flex flex-col gap-1 py-2 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded px-2 py-0.5 font-semibold ${
                          item.success
                            ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
                            : 'bg-rose-50 text-rose-800 ring-1 ring-rose-200'
                        }`}
                      >
                        {item.success ? 'Succeeded' : item.code || 'Failed'}
                      </span>
                      <Link
                        href={`/jobs/${item.jobId}`}
                        className="font-mono font-semibold text-sky-700 hover:underline"
                      >
                        {shortJobRef(item.jobId)}
                      </Link>
                      {outcomeJobNames[item.jobId] ? (
                        <span className="font-medium text-slate-800">
                          {outcomeJobNames[item.jobId]}
                        </span>
                      ) : null}
                    </div>
                    <span
                      className={
                        item.success ? 'text-emerald-800' : 'text-rose-800'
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
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {actionError}
        </div>
      ) : null}

      {/* Jobs Table */}
      {isLoading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Loading jobs...
        </div>
      ) : errorMessage ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800"
        >
          <p className="font-medium">{errorMessage}</p>
          {!dateRangeValidationError ? (
            <button
              type="button"
              onClick={() => void loadJobs()}
              className="mt-3 rounded-md border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
            >
              Retry
            </button>
          ) : null}
        </div>
      ) : jobs.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <p className="text-base font-semibold text-slate-800">
            No jobs found
          </p>
          <p className="mt-1 text-sm text-slate-500">
            {hasActiveFilters
              ? 'No jobs match your active search or filter criteria.'
              : isDispatcher
                ? 'No active jobs in the queue. Create a job or enable "Include archived".'
                : 'You do not have any jobs assigned yet.'}
          </p>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={handleClearAllFilters}
              className="mt-4 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              Clear all filters
            </button>
          ) : null}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  {isDispatcher ? (
                    <th className="w-10 px-3 py-3">
                      <input
                        type="checkbox"
                        aria-label="Select all visible eligible jobs"
                        checked={allVisibleEligibleSelected}
                        disabled={visibleEligibleJobs.length === 0 || isBulkSubmitting}
                        onChange={handleToggleSelectAllVisible}
                        className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-600 disabled:opacity-40"
                      />
                    </th>
                  ) : null}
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
                  const eligible = isJobBulkEligible(job);
                  const isSelected = Boolean(selectedJobsMap[job.id]);

                  return (
                    <tr
                      key={job.id}
                      className={
                        isSelected
                          ? 'bg-sky-50/60'
                          : isArchived
                            ? 'bg-slate-50/70'
                            : 'hover:bg-slate-50'
                      }
                    >
                      {isDispatcher ? (
                        <td className="px-3 py-3">
                          {eligible ? (
                            <input
                              type="checkbox"
                              aria-label={`Select job ${shortJobRef(job.id)} ${job.customerName}`}
                              checked={isSelected}
                              disabled={isBulkSubmitting}
                              onChange={() => toggleJobSelection(job)}
                              className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-600"
                            />
                          ) : (
                            <span
                              title="Archived and completed jobs cannot be bulk assigned"
                              className="text-xs text-slate-300"
                            >
                              —
                            </span>
                          )}
                        </td>
                      ) : null}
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

      {/* Bulk Assignment Confirmation Dialog */}
      {showBulkConfirm ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm bulk technician assignment"
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">
              Confirm Bulk Assignment
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Assign{' '}
              <span className="font-semibold text-slate-900">
                {selectedCount} job{selectedCount === 1 ? '' : 's'}
              </span>{' '}
              to{' '}
              <span className="font-semibold text-slate-900">
                {selectedBulkTechName}
              </span>
              ? Each job will be checked independently against existing
              schedules; overlapping or ineligible jobs will report individual
              failures without rolling back successful assignments.
            </p>

            <ul className="mt-4 max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs">
              {selectedJobsList.map((job) => (
                <li
                  key={job.id}
                  className="flex items-center justify-between gap-2 py-2"
                >
                  <div className="min-w-0">
                    <span className="font-mono font-semibold text-slate-700">
                      {shortJobRef(job.id)}
                    </span>{' '}
                    <span className="font-medium text-slate-900">
                      {job.customerName}
                    </span>
                  </div>
                  <span className="shrink-0 text-slate-500">
                    {formatDateTimeInBusinessTz(
                      job.scheduledStartAt,
                      businessTimezone,
                    )}
                  </span>
                </li>
              ))}
            </ul>

            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={isBulkSubmitting}
                onClick={() => setShowBulkConfirm(false)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isBulkSubmitting}
                onClick={() => void handleConfirmBulkAssign()}
                className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50"
              >
                {isBulkSubmitting
                  ? 'Assigning...'
                  : 'Confirm Bulk Assignment'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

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
              if (!prev[updatedJob.id]) {
                return prev;
              }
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
