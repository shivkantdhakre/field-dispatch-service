'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  Clock,
  Navigation,
  Plus,
  RefreshCw,
  Truck,
  UserCheck,
  UserPlus,
  Users,
  Wrench,
} from 'lucide-react';
import { AssignmentModal } from '@/components/AssignmentModal';
import { DailyCsvExportControl } from '@/components/DailyCsvExportControl';
import { PriorityBadge, StatusBadge, shortJobRef } from '@/components/JobBadges';
import { SlidingNumber } from '@/components/motion/sliding-number';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { RadialGauge } from '@/components/ui/radial-gauge';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { notifyLateAlertsChanged } from '@/lib/alerts-events';
import {
  extractDateAndTimeInBusinessTz,
  formatScheduledWindow,
} from '@/lib/datetime';
import { getUserInitials, pluralizeEn } from '@/lib/format';
import { getTechnicianProfileVisual } from '@/lib/technician-avatars';
import type {
  DashboardSummaryResponse,
  JobPriority,
  JobRecord,
  JobStatus,
  PaginatedJobsResponse,
} from '@/lib/types';
import { cn } from '@/lib/utils';

const STATUS_META: Array<{
  status: JobStatus;
  label: string;
  barColor: string;
  dotColor: string;
  icon: typeof CircleDashed;
}> = [
  {
    status: 'UNASSIGNED',
    label: 'Unassigned',
    barColor: 'bg-[#64748B]',
    dotColor: 'bg-[#64748B]',
    icon: CircleDashed,
  },
  {
    status: 'ASSIGNED',
    label: 'Assigned',
    barColor: 'bg-[#1D4ED8]',
    dotColor: 'bg-[#1D4ED8]',
    icon: UserCheck,
  },
  {
    status: 'EN_ROUTE',
    label: 'En Route',
    barColor: 'bg-[#D97706]',
    dotColor: 'bg-[#D97706]',
    icon: Navigation,
  },
  {
    status: 'ON_SITE',
    label: 'On Site',
    barColor: 'bg-[#0F766E]',
    dotColor: 'bg-[#0F766E]',
    icon: Wrench,
  },
  {
    status: 'COMPLETED',
    label: 'Completed',
    barColor: 'bg-[#15803D]',
    dotColor: 'bg-[#15803D]',
    icon: CheckCircle2,
  },
];

const STATUS_BLOCK_STYLE: Record<JobStatus, string> = {
  UNASSIGNED: 'border-[#DCE6F5] bg-[#F5F8FD] text-[#0B1D3A]',
  ASSIGNED: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#0B1D3A]',
  EN_ROUTE: 'border-[#FDE68A] bg-[#FEFCE8] text-[#0B1D3A]',
  ON_SITE: 'border-[#99F6E4] bg-[#F0FDFA] text-[#0B1D3A]',
  COMPLETED: 'border-[#BBF7D0] bg-[#F0FDF4] text-[#0B1D3A]',
};

function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-72" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-9 w-28 rounded-xl" />
          <Skeleton className="h-9 w-24 rounded-xl" />
        </div>
      </div>

      <div className="rounded-2xl border border-[#DCE6F5] bg-white p-5">
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-5">
          {[1, 2, 3, 4, 5].map((n) => (
            <div key={n} className="space-y-2">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-8 w-12" />
              <Skeleton className="h-3 w-28" />
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <Skeleton className="h-80 rounded-2xl border border-[#DCE6F5] bg-white lg:col-span-4" />
        <Skeleton className="h-80 rounded-2xl border border-[#DCE6F5] bg-white lg:col-span-8" />
      </div>
    </div>
  );
}

function extractError(payload: unknown, fallback: string): string {
  if (payload && typeof payload === 'object' && 'message' in payload) {
    const msg = (payload as { message?: string | string[] }).message;
    if (Array.isArray(msg)) return msg.join(', ');
    if (typeof msg === 'string' && msg.trim()) return msg;
  }
  return fallback;
}

function formatShortDay(dateStr: string): string {
  return dateStr.length >= 10 ? dateStr.slice(5) : dateStr;
}

function shiftCalendarDate(dateStr: string, deltaDays: number): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return dateStr;
  }
  const [y, m, d] = parts;
  const shifted = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatHourLabel(hour: number): string {
  const period = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:00 ${period}`;
}

export function DispatcherDashboardClient({
  userName,
  businessTimezone,
}: {
  userName: string;
  businessTimezone: string;
}) {
  const initialDate = useMemo(() => {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: businessTimezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const find = (t: string) =>
      parts.find((p) => p.type === t)?.value ?? '01';
    return `${find('year')}-${find('month')}-${find('day')}`;
  }, [businessTimezone]);

  const [summary, setSummary] = useState<DashboardSummaryResponse | null>(null);
  const [selectedBoardDate, setSelectedBoardDate] =
    useState<string>(initialDate);
  const [hasUserPickedDate, setHasUserPickedDate] = useState(false);
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | JobPriority>(
    'ALL',
  );
  const [unassignedJobs, setUnassignedJobs] = useState<JobRecord[]>([]);
  const [unassignedTotal, setUnassignedTotal] = useState<number>(0);
  const [boardJobs, setBoardJobs] = useState<JobRecord[]>([]);
  const [isLoadingBoard, setIsLoadingBoard] = useState(true);

  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [focusedBucketDate, setFocusedBucketDate] = useState<string | null>(
    null,
  );
  const [activeAssignJob, setActiveAssignJob] = useState<JobRecord | null>(
    null,
  );

  const loadBoardQueues = useCallback(async (boardDate: string) => {
    setIsLoadingBoard(true);
    setBoardError(null);
    try {
      const unassignedParams = new URLSearchParams({
        page: '1',
        pageSize: '40',
        status: 'UNASSIGNED',
        includeArchived: 'false',
        sortBy: 'scheduledStartAt',
        sortOrder: 'asc',
      });
      const scheduledParams = new URLSearchParams({
        page: '1',
        pageSize: '100',
        scheduledDateFrom: boardDate,
        scheduledDateTo: boardDate,
        includeArchived: 'false',
        sortBy: 'scheduledStartAt',
        sortOrder: 'asc',
      });

      const [unassignedRes, scheduledRes] = await Promise.all([
        fetch(`/api/jobs?${unassignedParams.toString()}`, {
          method: 'GET',
          cache: 'no-store',
        }),
        fetch(`/api/jobs?${scheduledParams.toString()}`, {
          method: 'GET',
          cache: 'no-store',
        }),
      ]);

      if (unassignedRes.ok) {
        const body =
          (await unassignedRes.json()) as PaginatedJobsResponse;
        setUnassignedJobs(body.data);
        setUnassignedTotal(body.meta.total);
      } else {
        setBoardError('Unable to refresh unassigned queue.');
      }

      if (scheduledRes.ok) {
        const body = (await scheduledRes.json()) as PaginatedJobsResponse;
        setBoardJobs(body.data);
      } else {
        setBoardError('Unable to refresh scheduled board assignments.');
      }
    } catch {
      setBoardError('Network error while syncing dispatch board queues.');
    } finally {
      setIsLoadingBoard(false);
    }
  }, []);

  const loadSummary = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const response = await fetch('/api/dashboard/summary', {
        method: 'GET',
        cache: 'no-store',
      });
      const payload = (await response.json().catch(() => null)) as unknown;

      if (!response.ok) {
        setErrorMessage(
          extractError(payload, 'Unable to load dashboard summary.'),
        );
        return;
      }

      const data = payload as DashboardSummaryResponse;
      setSummary(data);
      const effectiveDate = hasUserPickedDate
        ? selectedBoardDate
        : data.todayDate || initialDate;
      if (!hasUserPickedDate && data.todayDate) {
        setSelectedBoardDate(data.todayDate);
      }
      await loadBoardQueues(effectiveDate);
      notifyLateAlertsChanged();
    } catch {
      setErrorMessage('Network error while loading dashboard summary.');
    } finally {
      setIsLoading(false);
    }
  }, [hasUserPickedDate, initialDate, loadBoardQueues, selectedBoardDate]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const handleDateChange = (nextDate: string) => {
    if (!nextDate) return;
    setHasUserPickedDate(true);
    setSelectedBoardDate(nextDate);
    void loadBoardQueues(nextDate);
  };

  const tz = summary?.timezone || businessTimezone;

  const filteredUnassigned = useMemo(() => {
    if (priorityFilter === 'ALL') return unassignedJobs;
    return unassignedJobs.filter((j) => j.priority === priorityFilter);
  }, [priorityFilter, unassignedJobs]);

  const filteredBoardJobs = useMemo(() => {
    if (priorityFilter === 'ALL') return boardJobs;
    return boardJobs.filter((j) => j.priority === priorityFilter);
  }, [boardJobs, priorityFilter]);

  const timelineHours = useMemo(() => {
    let minHour = 8;
    let maxHour = 19;
    for (const job of filteredBoardJobs) {
      const { time } = extractDateAndTimeInBusinessTz(job.scheduledStartAt, tz);
      const hour = Number(time.split(':')[0]);
      if (!Number.isNaN(hour)) {
        if (hour < minHour) minHour = hour;
        if (hour > maxHour) maxHour = hour;
      }
    }
    const hours: number[] = [];
    for (let h = minHour; h <= maxHour; h += 1) {
      hours.push(h);
    }
    return hours;
  }, [filteredBoardJobs, tz]);

  const technicianColumns = useMemo(() => {
    return summary?.technicianWorkload ?? [];
  }, [summary]);

  const jobsByTechAndHour = useMemo(() => {
    const map = new Map<string, JobRecord[]>();
    for (const job of filteredBoardJobs) {
      if (job.assignedTechnicians.length === 0) continue;
      const { time } = extractDateAndTimeInBusinessTz(job.scheduledStartAt, tz);
      const hour = Number(time.split(':')[0]);
      if (Number.isNaN(hour)) continue;
      for (const assigned of job.assignedTechnicians) {
        const cellKey = `${assigned.id}__${hour}`;
        const existing = map.get(cellKey) ?? [];
        existing.push(job);
        map.set(cellKey, existing);
      }
    }
    return map;
  }, [filteredBoardJobs, tz]);

  const statusCountMap = useMemo(() => {
    const map = new Map<JobStatus, number>();
    for (const s of STATUS_META) map.set(s.status, 0);
    if (summary) {
      for (const item of summary.statusBreakdown) {
        map.set(item.status, item.count);
      }
    }
    return map;
  }, [summary]);

  const totalBreakdownCount = useMemo(() => {
    if (!summary) return 0;
    return summary.statusBreakdown.reduce((sum, item) => sum + item.count, 0);
  }, [summary]);

  const maxTechJobs = useMemo(() => {
    if (!summary || summary.technicianWorkload.length === 0) return 1;
    return Math.max(
      1,
      ...summary.technicianWorkload.map((item) => item.activeJobCount),
    );
  }, [summary]);

  const maxDailyCount = useMemo(() => {
    if (!summary || summary.completionTrend.length === 0) return 1;
    return Math.max(1, ...summary.completionTrend.map((item) => item.count));
  }, [summary]);

  const total14DayCompletions = useMemo(() => {
    if (!summary) return 0;
    return summary.completionTrend.reduce((sum, b) => sum + b.count, 0);
  }, [summary]);

  const selectedBucket = useMemo(() => {
    if (!summary || summary.completionTrend.length === 0) return null;
    if (focusedBucketDate) {
      return (
        summary.completionTrend.find((b) => b.date === focusedBucketDate) ??
        summary.completionTrend[summary.completionTrend.length - 1]
      );
    }
    return (
      summary.completionTrend.find((b) => b.date === summary.todayDate) ??
      summary.completionTrend[summary.completionTrend.length - 1] ??
      null
    );
  }, [focusedBucketDate, summary]);

  if (isLoading && !summary) {
    return <DashboardSkeleton />;
  }

  if (errorMessage && !summary) {
    return (
      <Alert variant="destructive" className="p-6 pl-6">
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2 font-bold">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
          <div>
            <Button
              variant="dangerOutline"
              size="sm"
              onClick={() => void loadSummary()}
              className="bg-white"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Retry</span>
            </Button>
          </div>
        </div>
      </Alert>
    );
  }

  if (!summary) return null;

  const lateCount = summary.kpis.lateJobs;

  return (
    <div className="space-y-6">
      {/* Operations Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#0B1D3A]">
            Dispatch Operations
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#475569] sm:text-sm">
            <span>
              Signed in as{' '}
              <strong className="font-semibold text-[#0B1D3A]">
                {userName}
              </strong>
            </span>
            <span className="text-[#CBD5E1]" aria-hidden="true">
              /
            </span>
            <span className="tabular-nums inline-flex items-center gap-1.5 font-mono text-xs text-[#475569]">
              <Clock className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
              {summary.todayDate} ({tz})
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="primary" size="md">
            <Link href="/jobs/new">
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Create Job</span>
            </Link>
          </Button>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="md"
                onClick={() => void loadSummary()}
                disabled={isLoading}
              >
                <RefreshCw
                  className={cn('h-3.5 w-3.5', isLoading && 'animate-spin')}
                  aria-hidden="true"
                />
                <span>Refresh</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Reload live board, KPI counts, and alerts</TooltipContent>
          </Tooltip>
        </div>
      </div>

      {errorMessage ? (
        <Alert
          variant="destructive"
          className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between [&>svg]:static"
        >
          <div className="flex items-center gap-2 text-sm font-medium text-[#991B1B]">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
          <Button
            variant="dangerOutline"
            size="xs"
            onClick={() => void loadSummary()}
            className="shrink-0 bg-white"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            <span>Retry</span>
          </Button>
        </Alert>
      ) : null}

      {boardError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FDE047] bg-[#FEF9C3] px-4 py-2.5 text-xs font-medium text-[#854D0E]"
        >
          <span>{boardError}</span>
          <Button
            variant="secondary"
            size="xs"
            onClick={() => void loadBoardQueues(selectedBoardDate)}
          >
            Retry board sync
          </Button>
        </div>
      ) : null}

      {/* Urgent Running-Late Escalation Banner */}
      {lateCount > 0 ? (
        <Alert
          variant="destructive"
          className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5 [&>svg]:static"
        >
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#FECACA] bg-white text-[#B91C1C]">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <AlertTitle className="text-sm font-bold text-[#991B1B]">
                {lateCount} running-late{' '}
                {pluralizeEn(lateCount, 'job')} require
                {lateCount === 1 ? 's' : ''} dispatcher review
              </AlertTitle>
              <AlertDescription className="mt-0.5 text-xs text-[#7F1D1D]">
                Active jobs past scheduled finish window without a dismissal for
                their current schedule version.
              </AlertDescription>
            </div>
          </div>

          <Button asChild variant="destructive" size="sm" className="shrink-0">
            <Link href="/alerts">
              <span>Review Late Alerts</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </Button>
        </Alert>
      ) : null}

      {/* Direction 1 Top KPI Telemetry Strip */}
      <section aria-label="Operational key metrics" className="@container">
        <div className="grid grid-cols-1 divide-y divide-[#DCE6F5] overflow-hidden rounded-2xl border border-[#DCE6F5] bg-white shadow-xs @xl:grid-cols-2 @xl:divide-x @4xl:grid-cols-5 @4xl:divide-y-0">
          <div data-testid="kpi-active-jobs" className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#475569]">Active Jobs</p>
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#1D4ED8]">
                <Briefcase className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <p className="tabular-nums font-display mt-2.5 text-3xl font-extrabold tracking-tight text-[#0B1D3A]">
              <SlidingNumber value={summary.kpis.activeJobs} />
            </p>
            <p className="mt-1 text-xs text-[#64748B]">Open service queue</p>
          </div>

          <div data-testid="kpi-unassigned-jobs" className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#475569]">
                Unassigned Jobs
              </p>
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#FEF9C3] text-[#854D0E]">
                <CircleDashed className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <p className="tabular-nums font-display mt-2.5 text-3xl font-extrabold tracking-tight text-[#0B1D3A]">
              <SlidingNumber value={summary.kpis.unassignedJobs} />
            </p>
            <p className="mt-1 text-xs text-[#64748B]">Awaiting crew match</p>
          </div>

          <div data-testid="kpi-in-progress" className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#475569]">
                In Progress
              </p>
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#E0F2FE] text-[#0369A1]">
                <Truck className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <p className="tabular-nums font-display mt-2.5 text-3xl font-extrabold tracking-tight text-[#0369A1]">
              <SlidingNumber value={summary.kpis.inProgressJobs} />
            </p>
            <p className="mt-1 text-xs text-[#64748B]">En route or on site</p>
          </div>

          <div data-testid="kpi-completed-today" className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#475569]">
                Completed Today
              </p>
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#047857]">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <p className="tabular-nums font-display mt-2.5 text-3xl font-extrabold tracking-tight text-[#047857]">
              <SlidingNumber value={summary.kpis.completedToday} />
            </p>
            <p className="tabular-nums mt-1 text-xs text-[#64748B]">
              Finished {summary.todayDate}
            </p>
          </div>

          <div
            data-testid="kpi-late-jobs"
            className={cn(
              'p-4 sm:p-5 @xl:col-span-2 @4xl:col-span-1',
              lateCount > 0 ? 'bg-[#FEF2F2]/65' : '',
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <p
                className={cn(
                  'text-xs font-semibold',
                  lateCount > 0 ? 'text-[#991B1B]' : 'text-[#475569]',
                )}
              >
                Late Jobs
              </p>
              <span
                className={cn(
                  'inline-flex h-8 w-8 items-center justify-center rounded-xl',
                  lateCount > 0
                    ? 'bg-rose-100 text-[#B91C1C]'
                    : 'bg-[#F5F8FD] text-[#64748B]',
                )}
              >
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <p
              className={cn(
                'tabular-nums font-display mt-2.5 text-3xl font-extrabold tracking-tight',
                lateCount > 0 ? 'text-[#B91C1C]' : 'text-[#0B1D3A]',
              )}
            >
              <SlidingNumber value={summary.kpis.lateJobs} />
            </p>
            <p
              className={cn(
                'mt-1 text-xs',
                lateCount > 0 ? 'font-medium text-[#B91C1C]' : 'text-[#64748B]',
              )}
            >
              {lateCount > 0 ? 'Past scheduled finish' : 'All jobs on schedule'}
            </p>
          </div>
        </div>
      </section>

      {/* Direction 1 Dispatch Board: Unassigned Queue + Daily Technician Timeline */}
      <section
        aria-labelledby="dispatch-board-heading"
        className="overflow-hidden rounded-2xl border border-[#DCE6F5] bg-white shadow-xs"
      >
        <div className="flex flex-col gap-3 border-b border-[#E8EFFA] px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <h2
              id="dispatch-board-heading"
              className="font-display text-xl font-extrabold tracking-tight text-[#0B1D3A]"
            >
              Dispatch Board
            </h2>
            <Badge
              variant={
                (isLoadingBoard ? summary.kpis.unassignedJobs : unassignedTotal) > 0
                  ? 'butter'
                  : 'default'
              }
            >
              {isLoadingBoard ? summary.kpis.unassignedJobs : unassignedTotal}{' '}
              unassigned
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-xl border border-[#DCE6F5] bg-[#F5F8FD] p-0.5">
              <button
                type="button"
                aria-label="Previous day"
                onClick={() =>
                  handleDateChange(shiftCalendarDate(selectedBoardDate, -1))
                }
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#475569] transition-colors hover:bg-white hover:text-[#0B1D3A]"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>

              <label className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-[#0B1D3A] focus-within:ring-2 focus-within:ring-[#1D4ED8]/30">
                <CalendarDays
                  className="h-3.5 w-3.5 text-[#1D4ED8]"
                  aria-hidden="true"
                />
                <input
                  type="date"
                  aria-label="Dispatch board date"
                  value={selectedBoardDate}
                  onChange={(e) => handleDateChange(e.target.value)}
                  className="bg-transparent font-mono text-xs font-semibold text-[#0B1D3A] focus:outline-none"
                />
              </label>

              <button
                type="button"
                aria-label="Next day"
                onClick={() =>
                  handleDateChange(shiftCalendarDate(selectedBoardDate, 1))
                }
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#475569] transition-colors hover:bg-white hover:text-[#0B1D3A]"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {selectedBoardDate !== (summary.todayDate || initialDate) ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleDateChange(summary.todayDate || initialDate)}
              >
                Today
              </Button>
            ) : null}

            <Select
              aria-label="Filter dispatch board priority"
              value={priorityFilter}
              onChange={(e) =>
                setPriorityFilter(e.target.value as 'ALL' | JobPriority)
              }
              className="h-9 w-36 text-xs"
            >
              <option value="ALL">All Priorities</option>
              <option value="URGENT">Urgent Only</option>
              <option value="HIGH">High Only</option>
              <option value="NORMAL">Normal Only</option>
              <option value="LOW">Low Only</option>
            </Select>

            <Button asChild variant="secondary" size="sm">
              <Link href="/bulk-dispatch">Bulk Dispatch</Link>
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 divide-y divide-[#E8EFFA] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
          {/* Left Panel: Unassigned Jobs Queue */}
          <div className="flex flex-col lg:col-span-4">
            <div className="flex items-center justify-between border-b border-[#E8EFFA] bg-[#F5F8FD] px-4 py-2.5">
              <span className="text-xs font-bold text-[#0B1D3A]">
                Unassigned Jobs ({filteredUnassigned.length})
              </span>
              <Link
                href="/jobs?status=UNASSIGNED"
                className="text-xs font-semibold text-[#1D4ED8] hover:underline"
              >
                Open queue →
              </Link>
            </div>

            <div className="fsd-scroll max-h-[540px] flex-1 divide-y divide-[#E8EFFA] overflow-y-auto">
              {filteredUnassigned.length === 0 ? (
                <div className="flex flex-col items-center justify-center px-5 py-12 text-center">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#EFF6FF] text-[#1D4ED8]">
                    <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <p className="mt-3 text-sm font-semibold text-[#0B1D3A]">
                    No matching unassigned jobs
                  </p>
                  <p className="mt-1 text-xs text-[#64748B]">
                    Active work orders under this filter are matched to crew
                    members.
                  </p>
                </div>
              ) : (
                filteredUnassigned.map((job) => (
                  <div
                    key={job.id}
                    className="space-y-2 p-3.5 transition-colors hover:bg-[#F5F8FD]/70"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <PriorityBadge priority={job.priority} />
                      <span className="font-mono text-[11px] font-medium text-[#64748B]">
                        {shortJobRef(job.id)} · {job.estimatedDurationMinutes}m
                      </span>
                    </div>

                    <div className="min-w-0">
                      <Link
                        href={`/jobs/${job.id}`}
                        className="block truncate text-sm font-bold text-[#0B1D3A] hover:text-[#1D4ED8] hover:underline"
                      >
                        {job.customerName}
                      </Link>
                      <p className="line-clamp-1 text-xs text-[#475569]">
                        {job.description}
                      </p>
                      <p className="mt-0.5 line-clamp-1 text-[11px] text-[#64748B]">
                        {job.siteAddress}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="tabular-nums font-mono text-[11px] text-[#475569]">
                        {formatScheduledWindow(
                          job.scheduledStartAt,
                          job.estimatedDurationMinutes,
                          tz,
                        )}
                      </span>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => setActiveAssignJob(job)}
                        className="h-7 px-2.5 text-xs"
                      >
                        <UserPlus className="h-3 w-3" aria-hidden="true" />
                        <span>Assign</span>
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Right Panel: Hourly Technician Timeline */}
          <div className="flex flex-col lg:col-span-8">
            <div className="flex items-center justify-between border-b border-[#E8EFFA] bg-[#F5F8FD] px-4 py-2.5">
              <span className="text-xs font-bold text-[#0B1D3A]">
                Technician Schedule ({selectedBoardDate})
              </span>
              <span className="tabular-nums font-mono text-[11px] text-[#475569]">
                {filteredBoardJobs.length} scheduled{' '}
                {pluralizeEn(filteredBoardJobs.length, 'job')}
                {isLoadingBoard ? ' · Syncing…' : ''}
              </span>
            </div>

            {technicianColumns.length === 0 ? (
              <div className="flex flex-1 items-center justify-center p-10 text-sm text-[#64748B]">
                No active technicians available for schedule mapping.
              </div>
            ) : (
              <div className="fsd-scroll max-h-[540px] overflow-auto">
                <table className="w-full min-w-[680px] border-collapse text-left">
                  <thead className="sticky top-0 z-10 bg-white">
                    <tr className="border-b border-[#DCE6F5]">
                      <th className="w-20 border-r border-[#E8EFFA] px-3 py-2.5 font-mono text-[11px] font-semibold text-[#64748B]">
                        Time
                      </th>
                      {technicianColumns.map((tech) => {
                        const visual = getTechnicianProfileVisual(tech.name);
                        return (
                          <th
                            key={tech.id}
                            className="min-w-[155px] border-r border-[#E8EFFA] px-3 py-2.5 last:border-r-0"
                          >
                            <div className="flex items-center gap-2">
                              <Avatar className="h-7 w-7 shrink-0">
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
                              <div className="min-w-0">
                                <p className="truncate text-xs font-bold text-[#0B1D3A]">
                                  {tech.name}
                                </p>
                                <p className="truncate text-[11px] font-normal text-[#64748B]">
                                  {visual?.specialty ?? 'Technician'}
                                </p>
                              </div>
                            </div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-[#E8EFFA]">
                    {timelineHours.map((hour) => {
                      const hh = String(hour).padStart(2, '0');
                      return (
                        <tr key={hour} className="align-top">
                          <td className="border-r border-[#E8EFFA] bg-[#FAF8F2]/60 px-3 py-3 font-mono text-[11px] font-semibold text-[#64748B] whitespace-nowrap">
                            {formatHourLabel(hour)}
                          </td>

                          {technicianColumns.map((tech) => {
                            const cellJobs =
                              jobsByTechAndHour.get(`${tech.id}__${hour}`) ??
                              [];
                            return (
                              <td
                                key={`${tech.id}-${hour}`}
                                className="border-r border-[#E8EFFA] p-1.5 last:border-r-0"
                              >
                                {cellJobs.length === 0 ? (
                                  <Link
                                    href={`/jobs/new?date=${selectedBoardDate}&time=${hh}:00`}
                                    aria-label={`Schedule new job at ${hh}:00`}
                                    className="group flex h-10 w-full items-center justify-center rounded-lg border border-transparent text-[#CBD5E1] transition-colors hover:border-[#DCE6F5] hover:bg-[#F5F8FD] hover:text-[#1D4ED8]"
                                  >
                                    <Plus
                                      className="h-3.5 w-3.5 opacity-40 transition-opacity group-hover:opacity-100"
                                      aria-hidden="true"
                                    />
                                  </Link>
                                ) : (
                                  <div className="space-y-1.5">
                                    {cellJobs.map((job) => (
                                      <div
                                        key={job.id}
                                        className={cn(
                                          'rounded-xl border p-2 shadow-2xs',
                                          STATUS_BLOCK_STYLE[job.status],
                                        )}
                                      >
                                        <div className="flex items-center justify-between gap-1">
                                          <Link
                                            href={`/jobs/${job.id}`}
                                            className="truncate text-xs font-bold text-[#0B1D3A] hover:text-[#1D4ED8] hover:underline"
                                          >
                                            {job.customerName}
                                          </Link>
                                          {job.status !== 'COMPLETED' &&
                                          job.archivedAt === null ? (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setActiveAssignJob(job)
                                              }
                                              className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-[#1D4ED8] hover:bg-white focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:outline-none"
                                            >
                                              Reassign
                                            </button>
                                          ) : null}
                                        </div>
                                        <p className="mt-0.5 line-clamp-1 text-[11px] text-[#475569]">
                                          {job.description}
                                        </p>
                                        <div className="mt-1.5 flex items-center justify-between gap-1">
                                          <StatusBadge status={job.status} />
                                          <span className="font-mono text-[11px] text-[#64748B]">
                                            {job.estimatedDurationMinutes}m
                                          </span>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Main Analytics Grid: Technician Workload + Today's Overview Gauges & Status Breakdown */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section
          aria-labelledby="technician-workload-heading"
          className="rounded-2xl border border-[#DCE6F5] bg-white shadow-xs lg:col-span-6"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#E8EFFA] px-5 py-4">
            <div>
              <h3
                id="technician-workload-heading"
                className="font-display text-lg font-extrabold tracking-tight text-[#0B1D3A]"
              >
                Technician Workload
              </h3>
              <p className="mt-0.5 text-xs text-[#64748B]">
                Open assigned visits per active technician
              </p>
            </div>
            <span className="tabular-nums inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[#475569]">
              <Users className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
              {summary.technicianWorkload.length} active{' '}
              {pluralizeEn(summary.technicianWorkload.length, 'technician')}
            </span>
          </div>

          <div className="px-5 py-2">
            {summary.technicianWorkload.length === 0 ? (
              <div className="my-4 rounded-xl bg-[#F5F8FD] p-6 text-center text-sm text-[#64748B]">
                No active technicians found in roster.
              </div>
            ) : (
              <div className="divide-y divide-[#E8EFFA]">
                {summary.technicianWorkload.map((tech) => {
                  const pct = Math.round(
                    (tech.activeJobCount / maxTechJobs) * 100,
                  );
                  const isTopLoad =
                    maxTechJobs > 0 && tech.activeJobCount === maxTechJobs;
                  const visual = getTechnicianProfileVisual(tech.name);

                  return (
                    <div
                      key={tech.id}
                      data-testid={`tech-workload-${tech.id}`}
                      className="space-y-2 py-3.5"
                    >
                      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Avatar className="h-7 w-7 shrink-0">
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
                          <div className="min-w-0 flex flex-wrap items-center gap-1.5 sm:gap-2">
                            <span className="text-sm font-semibold text-[#0B1D3A]">
                              {tech.name}
                            </span>
                            {isTopLoad ? (
                              <Badge variant="butter" className="shrink-0">
                                Highest Load
                              </Badge>
                            ) : null}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center justify-between gap-3 pl-9.5 sm:justify-end sm:pl-0">
                          <span className="tabular-nums font-mono text-xs font-semibold text-[#334155]">
                            {tech.activeJobCount} active{' '}
                            {pluralizeEn(tech.activeJobCount, 'job')}
                          </span>
                          <Link
                            href={`/jobs?technicianId=${tech.id}`}
                            className="text-xs font-semibold text-[#1D4ED8] hover:underline"
                          >
                            View Jobs
                          </Link>
                        </div>
                      </div>

                      <Progress
                        value={pct}
                        aria-label={`${tech.name} active workload percentage`}
                        indicatorClassName={
                          isTopLoad
                            ? 'bg-[#D97706]'
                            : tech.activeJobCount > 0
                              ? 'bg-[#1D4ED8]'
                              : 'bg-[#CBD5E1]'
                        }
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        <Card className="lg:col-span-6">
          <CardHeader className="flex-row items-center justify-between space-y-0 border-b border-[#E8EFFA]">
            <div>
              <CardTitle id="status-breakdown-heading">
                Today’s Overview &amp; Status Breakdown
              </CardTitle>
              <CardDescription className="mt-0.5">
                Distribution across active operational stages
              </CardDescription>
            </div>
            <span className="tabular-nums font-mono text-xs font-semibold text-[#64748B]">
              {totalBreakdownCount} active-record{' '}
              {pluralizeEn(totalBreakdownCount, 'job')}
            </span>
          </CardHeader>

          <CardContent className="space-y-4 pt-4">
            {/* Direction 1 Radial Gauges */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <RadialGauge
                value={summary.kpis.inProgressJobs}
                total={Math.max(1, summary.kpis.activeJobs)}
                label="In Progress"
                sublabel="En route or on site"
                strokeColor="#1D4ED8"
              />
              <RadialGauge
                value={summary.kpis.completedToday}
                total={Math.max(1, summary.kpis.completedToday + summary.kpis.activeJobs)}
                label="Completed Today"
                sublabel={summary.todayDate}
                strokeColor="#15803D"
              />
            </div>

            {/* Segmented proportion rail */}
            <div
              className="flex h-2 w-full overflow-hidden rounded-full bg-[#E8EFFA]"
              aria-hidden="true"
            >
              {STATUS_META.map((item) => {
                const count = statusCountMap.get(item.status) ?? 0;
                const widthPct =
                  totalBreakdownCount > 0
                    ? (count / totalBreakdownCount) * 100
                    : 0;
                if (widthPct <= 0) return null;
                return (
                  <div
                    key={item.status}
                    className={cn(
                      'h-full transition-[width] duration-300',
                      item.barColor,
                    )}
                    style={{ width: `${widthPct}%` }}
                  />
                );
              })}
            </div>

            {/* Flattened hairline rows preserving status-breakdown-* testids */}
            <div className="divide-y divide-[#E8EFFA]">
              {STATUS_META.map((item) => {
                const Icon = item.icon;
                const count = statusCountMap.get(item.status) ?? 0;
                const share =
                  totalBreakdownCount > 0
                    ? Math.round((count / totalBreakdownCount) * 100)
                    : 0;

                return (
                  <div
                    key={item.status}
                    data-testid={`status-breakdown-${item.status}`}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        aria-hidden="true"
                        className={cn('h-2 w-2 shrink-0 rounded-full', item.dotColor)}
                      />
                      <Icon
                        className="h-3.5 w-3.5 shrink-0 text-[#64748B]"
                        aria-hidden="true"
                      />
                      <span className="truncate text-sm font-medium text-[#0B1D3A]">
                        {item.label}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-4">
                      <span className="tabular-nums w-10 text-right font-mono text-xs text-[#64748B]">
                        {share}%
                      </span>
                      <span className="tabular-nums min-w-[2.25rem] text-right font-mono text-sm font-bold text-[#0B1D3A]">
                        {count}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 14-Day Completion Histogram */}
      <Card>
        <CardHeader className="flex-col gap-3 border-b border-[#E8EFFA] sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>14-Day Completion Trend</CardTitle>
            <CardDescription className="mt-0.5 tabular-nums">
              {summary.completionTrend[0]?.date} to{' '}
              {
                summary.completionTrend[summary.completionTrend.length - 1]
                  ?.date
              }{' '}
              ({tz})
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            {selectedBucket ? (
              <div className="tabular-nums rounded-xl border border-[#DCE6F5] bg-[#F5F8FD] px-3 py-1.5 font-medium text-[#334155]">
                Selected{' '}
                <span className="font-mono font-bold text-[#0B1D3A]">
                  {selectedBucket.date}
                </span>
                : {selectedBucket.count} completed
              </div>
            ) : null}
            <span className="tabular-nums font-semibold text-[#0B1D3A]">
              14-day total: {total14DayCompletions}
            </span>
          </div>
        </CardHeader>

        <CardContent className="pt-5">
          <div className="relative">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-12 border-t border-dashed border-[#DCE6F5]"
            />

            <div className="grid grid-cols-7 gap-2 sm:grid-cols-14 sm:gap-2">
              {summary.completionTrend.map((bucket) => {
                const heightPercent =
                  bucket.count === 0
                    ? 0
                    : Math.max(
                        18,
                        Math.round((bucket.count / maxDailyCount) * 100),
                      );
                const isToday = bucket.date === summary.todayDate;
                const isSelected = selectedBucket?.date === bucket.date;

                return (
                  <button
                    key={bucket.date}
                    type="button"
                    data-testid="completion-day-bucket"
                    data-date={bucket.date}
                    data-count={bucket.count}
                    aria-label={`${bucket.date}: ${bucket.count} completed`}
                    onClick={() => setFocusedBucketDate(bucket.date)}
                    onMouseEnter={() => setFocusedBucketDate(bucket.date)}
                    className={cn(
                      'group flex flex-col items-center rounded-xl px-1 py-1.5 transition-colors focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:outline-none',
                      isSelected ? 'bg-[#EFF6FF]/70' : 'hover:bg-[#F5F8FD]',
                    )}
                  >
                    <span
                      className={cn(
                        'tabular-nums mb-1.5 font-mono text-xs font-semibold',
                        bucket.count > 0
                          ? isToday
                            ? 'text-[#15803D]'
                            : 'text-[#0B1D3A]'
                          : 'text-[#94A3B8]',
                      )}
                    >
                      {bucket.count}
                    </span>

                    <div className="flex h-24 w-full items-end justify-center border-b border-[#DCE6F5] px-1 pb-0.5">
                      <div
                        className={cn(
                          'w-full max-w-[18px] rounded-t-sm transition-[height,background-color] duration-300',
                          bucket.count === 0
                            ? 'h-[3px] bg-[#DCE6F5] group-hover:bg-[#B6C8E2]'
                            : isToday
                              ? 'bg-[#15803D]'
                              : isSelected
                                ? 'bg-[#1D4ED8]'
                                : 'bg-[#3B82F6]',
                        )}
                        style={
                          bucket.count > 0
                            ? { height: `${heightPercent}%` }
                            : undefined
                        }
                      />
                    </div>

                    <span
                      className={cn(
                        'tabular-nums mt-1.5 font-mono text-[11px]',
                        isToday
                          ? 'font-bold text-[#15803D]'
                          : 'text-[#64748B]',
                      )}
                    >
                      {formatShortDay(bucket.date)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Daily Dispatch Sheet Export Bar */}
      <DailyCsvExportControl
        defaultDate={summary.todayDate || initialDate}
        businessTimezone={tz}
      />

      {activeAssignJob ? (
        <AssignmentModal
          job={activeAssignJob}
          businessTimezone={tz}
          onClose={() => setActiveAssignJob(null)}
          onJobUpdated={() => {
            void loadSummary();
          }}
        />
      ) : null}
    </div>
  );
}
