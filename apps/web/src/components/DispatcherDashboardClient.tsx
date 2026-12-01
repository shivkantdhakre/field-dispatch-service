'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  CheckCircle2,
  CircleDashed,
  Clock,
  Layers,
  Plus,
  RefreshCw,
  Truck,
  UserCheck,
  Users,
  Wrench,
} from 'lucide-react';
import { DailyCsvExportControl } from '@/components/DailyCsvExportControl';
import { Button } from '@/components/ui/Button';
import { notifyLateAlertsChanged } from '@/lib/alerts-events';
import type { DashboardSummaryResponse, JobStatus } from '@/lib/types';
import { cn } from '@/lib/utils';

const STATUS_META: Array<{
  status: JobStatus;
  label: string;
  barClass: string;
  pillClass: string;
  Icon: typeof CircleDashed;
}> = [
  {
    status: 'UNASSIGNED',
    label: 'Unassigned',
    barClass: 'bg-[#64748B]',
    pillClass: 'border-[#CBD5E1] bg-[#F1F5F9] text-[#334155]',
    Icon: CircleDashed,
  },
  {
    status: 'ASSIGNED',
    label: 'Assigned',
    barClass: 'bg-[#1D4ED8]',
    pillClass: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]',
    Icon: UserCheck,
  },
  {
    status: 'EN_ROUTE',
    label: 'En Route',
    barClass: 'bg-[#D97706]',
    pillClass: 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]',
    Icon: Truck,
  },
  {
    status: 'ON_SITE',
    label: 'On Site',
    barClass: 'bg-[#0F766E]',
    pillClass: 'border-[#99F6E4] bg-[#F0FDFA] text-[#0F766E]',
    Icon: Wrench,
  },
  {
    status: 'COMPLETED',
    label: 'Completed',
    barClass: 'bg-[#15803D]',
    pillClass: 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]',
    Icon: CheckCircle2,
  },
];

function extractError(payload: unknown, fallback: string): string {
  if (payload && typeof payload === 'object' && 'message' in payload) {
    const raw = (payload as { message?: string | string[] }).message;
    if (Array.isArray(raw)) return raw.join(', ');
    if (typeof raw === 'string' && raw.trim()) return raw;
  }
  return fallback;
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6 animate-pulse" aria-busy="true">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <div className="h-7 w-56 rounded-lg bg-[#E2E8F0]" />
          <div className="h-4 w-72 rounded-md bg-[#E2E8F0]" />
        </div>
        <div className="flex gap-2">
          <div className="h-9 w-28 rounded-lg bg-[#E2E8F0]" />
          <div className="h-9 w-24 rounded-lg bg-[#E2E8F0]" />
          <div className="h-9 w-28 rounded-lg bg-[#E2E8F0]" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 xl:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className="h-28 rounded-xl border border-[#DCE2EA] bg-white p-4"
          >
            <div className="h-3.5 w-24 rounded bg-[#E2E8F0]" />
            <div className="mt-4 h-7 w-14 rounded bg-[#E2E8F0]" />
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="h-72 rounded-xl border border-[#DCE2EA] bg-white p-5" />
        <div className="h-72 rounded-xl border border-[#DCE2EA] bg-white p-5" />
      </div>
    </div>
  );
}

export function DispatcherDashboardClient({
  userName,
  initialDate,
  businessTimezone,
}: {
  userName: string;
  initialDate?: string;
  businessTimezone: string;
}) {
  const fallbackDate = useMemo(() => {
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
  const [summary, setSummary] = useState<DashboardSummaryResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [focusedBucketDate, setFocusedBucketDate] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const loadSummary = useCallback(async (isManualRefresh = false) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    if (isManualRefresh) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }
    setErrorMessage(null);

    try {
      const response = await fetch('/api/dashboard/summary', {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
      const payload = (await response.json().catch(() => null)) as unknown;

      if (!response.ok) {
        setErrorMessage(extractError(payload, 'Unable to load dashboard summary.'));
        return;
      }

      const data = payload as DashboardSummaryResponse;
      setSummary(data);
      notifyLateAlertsChanged();
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setErrorMessage('Network error while loading dashboard summary.');
      }
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary(false);
    return () => {
      abortRef.current?.abort();
    };
  }, [loadSummary]);

  const statusTotals = useMemo(() => {
    if (!summary) return new Map<JobStatus, number>();
    return new Map(
      summary.statusBreakdown.map((item) => [item.status, item.count]),
    );
  }, [summary]);

  const totalNonArchivedJobs = useMemo(() => {
    if (!summary) return 0;
    return summary.statusBreakdown.reduce((sum, item) => sum + item.count, 0);
  }, [summary]);

  const maxWorkloadCount = useMemo(() => {
    if (!summary || summary.technicianWorkload.length === 0) return 1;
    return Math.max(
      1,
      ...summary.technicianWorkload.map((item) => item.activeJobCount),
    );
  }, [summary]);

  const maxDailyCompleted = useMemo(() => {
    if (!summary || summary.completionTrend.length === 0) return 1;
    return Math.max(
      1,
      ...summary.completionTrend.map((item) => item.count),
    );
  }, [summary]);

  const total14DayCompleted = useMemo(() => {
    if (!summary) return 0;
    return summary.completionTrend.reduce((sum, b) => sum + b.count, 0);
  }, [summary]);

  const selectedBucket = useMemo(() => {
    if (!summary || summary.completionTrend.length === 0) return null;
    if (focusedBucketDate) {
      return (
        summary.completionTrend.find((b) => b.date === focusedBucketDate) ??
        null
      );
    }
    return (
      summary.completionTrend.find((b) => b.date === summary.todayDate) ??
      summary.completionTrend[summary.completionTrend.length - 1] ??
      null
    );
  }, [summary, focusedBucketDate]);

  if (isLoading && !summary) {
    return <DashboardSkeleton />;
  }

  if (errorMessage && !summary) {
    return (
      <div
        role="alert"
        className="fsd-surface border-[#FECACA] bg-[#FEF2F2] p-6 text-sm text-[#B91C1C]"
      >
        <p className="font-semibold">{errorMessage}</p>
        <Button
          variant="dangerOutline"
          size="sm"
          onClick={() => void loadSummary(false)}
          className="mt-3 bg-white"
        >
          Retry
        </Button>
      </div>
    );
  }

  if (!summary) return null;

  const lateCount = summary.kpis.lateJobs;

  return (
    <div className="space-y-6">
      {/* Header & Single-Row Operations Bar */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">
            Dispatch Operations
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#475569]">
            <span>
              Signed in as{' '}
              <strong className="font-semibold text-[#0F172A]">
                {userName}
              </strong>
            </span>
            <span className="text-[#CBD5E1]" aria-hidden="true">
              /
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium text-[#475569]">
              <Clock className="h-3.5 w-3.5 text-[#64748B]" aria-hidden="true" />
              <span>
                {summary.todayDate} ({summary.timezone || businessTimezone})
              </span>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/jobs/new"
            className="fsd-interactive-btn inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3.5 text-xs font-semibold text-white shadow-xs hover:bg-[#1E40AF]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Create Job</span>
          </Link>
          <Link
            href="/jobs"
            className="fsd-interactive-btn inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCE2EA] bg-white px-3 text-xs font-semibold text-[#0F172A] hover:border-[#B8C4D4] hover:bg-[#F8FAFC]"
          >
            <Briefcase className="h-3.5 w-3.5 text-[#475569]" aria-hidden="true" />
            <span>All Jobs</span>
          </Link>
          <Link
            href="/bulk-dispatch"
            className="fsd-interactive-btn inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCE2EA] bg-white px-3 text-xs font-semibold text-[#0F172A] hover:border-[#B8C4D4] hover:bg-[#F8FAFC]"
          >
            <Layers className="h-3.5 w-3.5 text-[#475569]" aria-hidden="true" />
            <span>Bulk Dispatch</span>
          </Link>
          <Link
            href="/technicians"
            className="fsd-interactive-btn inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCE2EA] bg-white px-3 text-xs font-semibold text-[#0F172A] hover:border-[#B8C4D4] hover:bg-[#F8FAFC]"
          >
            <Users className="h-3.5 w-3.5 text-[#475569]" aria-hidden="true" />
            <span>Technicians</span>
          </Link>
          <Button
            variant="secondary"
            size="sm"
            disabled={isRefreshing}
            onClick={() => void loadSummary(true)}
            className="h-9"
          >
            <RefreshCw
              className={cn(
                'h-3.5 w-3.5 text-[#475569]',
                isRefreshing && 'animate-spin',
              )}
              aria-hidden="true"
            />
            <span>{isRefreshing ? 'Refreshing…' : 'Refresh'}</span>
          </Button>
        </div>
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="fsd-surface border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C]"
        >
          {errorMessage}
        </div>
      ) : null}

      {/* Running-late Escalation Notice (Top priority if active) */}
      {lateCount > 0 ? (
        <div
          role="region"
          aria-label="Running-late dispatch notice"
          className="flex flex-col gap-3 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5"
        >
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#FCA5A5] bg-white text-[#B91C1C]">
              <AlertTriangle className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-bold text-[#991B1B]">
                {lateCount} running-late job{lateCount === 1 ? ' requires' : 's require'} dispatcher review
              </p>
              <p className="mt-0.5 text-xs text-[#991B1B]/90">
                Active jobs whose scheduled completion window has elapsed without a dismissal for the current schedule.
              </p>
            </div>
          </div>

          <Link
            href="/alerts"
            className="fsd-interactive-btn inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#B91C1C] px-4 text-xs font-semibold text-white hover:bg-[#991B1B]"
          >
            <span>Review Late Alerts</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      ) : null}

      {/* KPI Strip */}
      <section aria-label="Operational KPIs">
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 xl:grid-cols-5">
          <div
            data-testid="kpi-active-jobs"
            className="fsd-surface p-4 sm:p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#475569]">
                Active Jobs
              </p>
              <Briefcase
                className="h-4 w-4 text-[#1D4ED8]"
                aria-hidden="true"
              />
            </div>
            <p className="tabular-nums mt-3 text-3xl font-bold tracking-tight text-[#0F172A]">
              {summary.kpis.activeJobs}
            </p>
            <p className="mt-1 text-xs text-[#64748B]">Open service queue</p>
          </div>

          <div
            data-testid="kpi-unassigned-jobs"
            className="fsd-surface p-4 sm:p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#475569]">
                Unassigned Jobs
              </p>
              <CircleDashed
                className="h-4 w-4 text-[#64748B]"
                aria-hidden="true"
              />
            </div>
            <p className="tabular-nums mt-3 text-3xl font-bold tracking-tight text-[#0F172A]">
              {summary.kpis.unassignedJobs}
            </p>
            <p className="mt-1 text-xs text-[#64748B]">Awaiting crew match</p>
          </div>

          <div
            data-testid="kpi-in-progress"
            className="fsd-surface p-4 sm:p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#475569]">
                In Progress
              </p>
              <Truck className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
            </div>
            <p className="tabular-nums mt-3 text-3xl font-bold tracking-tight text-[#0F766E]">
              {summary.kpis.inProgressJobs}
            </p>
            <p className="mt-1 text-xs text-[#64748B]">
              En route or on site
            </p>
          </div>

          <div
            data-testid="kpi-completed-today"
            className="fsd-surface p-4 sm:p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#475569]">
                Completed Today
              </p>
              <CheckCircle2
                className="h-4 w-4 text-[#15803D]"
                aria-hidden="true"
              />
            </div>
            <p className="tabular-nums mt-3 text-3xl font-bold tracking-tight text-[#15803D]">
              {summary.kpis.completedToday}
            </p>
            <p className="mt-1 text-xs text-[#64748B]">
              Finished {summary.todayDate}
            </p>
          </div>

          <div
            data-testid="kpi-late-jobs"
            className={cn(
              'col-span-2 rounded-xl border p-4 sm:col-span-1 sm:p-5',
              lateCount > 0
                ? 'border-[#FCA5A5] bg-[#FEF2F2]'
                : 'border-[#DCE2EA] bg-white',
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
              <AlertTriangle
                className={cn(
                  'h-4 w-4',
                  lateCount > 0 ? 'text-[#B91C1C]' : 'text-[#64748B]',
                )}
                aria-hidden="true"
              />
            </div>
            <p
              className={cn(
                'tabular-nums mt-3 text-3xl font-bold tracking-tight',
                lateCount > 0 ? 'text-[#B91C1C]' : 'text-[#0F172A]',
              )}
            >
              {lateCount}
            </p>
            <p
              className={cn(
                'mt-1 text-xs',
                lateCount > 0 ? 'text-[#991B1B]' : 'text-[#64748B]',
              )}
            >
              Past scheduled finish
            </p>
          </div>
        </div>
      </section>

      {/* Daily CSV Sheet Control */}
      <DailyCsvExportControl
        defaultDate={summary.todayDate || initialDate || fallbackDate}
        businessTimezone={summary.timezone || businessTimezone}
      />

      {/* Status Breakdown + Technician Workload */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section
          aria-labelledby="status-breakdown-heading"
          className="fsd-surface p-5"
        >
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <h2
                id="status-breakdown-heading"
                className="text-base font-bold text-[#0F172A]"
              >
                Status Breakdown
              </h2>
              <p className="mt-0.5 text-xs text-[#64748B]">
                Distribution across active operational stages
              </p>
            </div>
            <span className="tabular-nums text-xs font-semibold text-[#475569]">
              {totalNonArchivedJobs} active-record job
              {totalNonArchivedJobs === 1 ? '' : 's'}
            </span>
          </div>

          <div
            className="mt-4 flex h-2.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]"
            aria-hidden="true"
          >
            {STATUS_META.map((item) => {
              const count = statusTotals.get(item.status) ?? 0;
              if (count === 0 || totalNonArchivedJobs === 0) return null;
              const pct = (count / totalNonArchivedJobs) * 100;
              return (
                <div
                  key={item.status}
                  style={{ width: `${pct}%` }}
                  className={cn('h-full', item.barClass)}
                />
              );
            })}
          </div>

          <ul className="mt-4 space-y-2">
            {STATUS_META.map((item) => {
              const count = statusTotals.get(item.status) ?? 0;
              const pct =
                totalNonArchivedJobs > 0
                  ? Math.round((count / totalNonArchivedJobs) * 100)
                  : 0;
              const Icon = item.Icon;

              return (
                <li
                  key={item.status}
                  data-testid={`status-breakdown-${item.status}`}
                  className="flex items-center justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={cn(
                        'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border',
                        item.pillClass,
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <span className="truncate text-sm font-medium text-[#0F172A]">
                      {item.label}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className="tabular-nums text-xs font-medium text-[#64748B]">
                      {pct}%
                    </span>
                    <span
                      className={cn(
                        'tabular-nums min-w-[2.25rem] rounded-md border px-2 py-0.5 text-center font-mono text-xs font-semibold',
                        item.pillClass,
                      )}
                    >
                      {count}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <section
          aria-labelledby="tech-workload-heading"
          className="fsd-surface p-5"
        >
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <h2
                id="tech-workload-heading"
                className="text-base font-bold text-[#0F172A]"
              >
                Technician Workload
              </h2>
              <p className="mt-0.5 text-xs text-[#64748B]">
                Open assigned visits per active technician
              </p>
            </div>
            <span className="tabular-nums text-xs font-semibold text-[#475569]">
              {summary.technicianWorkload.length} active technician
              {summary.technicianWorkload.length === 1 ? '' : 's'}
            </span>
          </div>

          {summary.technicianWorkload.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-8 text-center text-sm text-[#64748B]">
              No active technicians found.
            </div>
          ) : (
            <ul className="mt-4 space-y-2.5">
              {summary.technicianWorkload.map((tech) => {
                const widthPct =
                  tech.activeJobCount > 0
                    ? Math.max(
                        8,
                        Math.round(
                          (tech.activeJobCount / maxWorkloadCount) * 100,
                        ),
                      )
                    : 0;
                const isPeak =
                  tech.activeJobCount > 0 &&
                  tech.activeJobCount === maxWorkloadCount;

                return (
                  <li
                    key={tech.id}
                    data-testid={`tech-workload-${tech.id}`}
                    className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-sm font-semibold text-[#0F172A]">
                          {tech.name}
                        </span>
                        {isPeak ? (
                          <span className="shrink-0 rounded border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#B45309]">
                            Highest Load
                          </span>
                        ) : null}
                      </div>
                      <span className="tabular-nums shrink-0 text-xs font-semibold text-[#475569]">
                        {tech.activeJobCount} active job
                        {tech.activeJobCount === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                      <div
                        style={{ width: `${widthPct}%` }}
                        className={cn(
                          'h-full rounded-full transition-[width] duration-300',
                          isPeak ? 'bg-[#D97706]' : 'bg-[#1D4ED8]',
                        )}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Responsive 14-Day Completion Trend (7x2 on mobile, 14x1 on md+) */}
      <section
        aria-labelledby="completion-trend-heading"
        className="fsd-surface p-5"
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2
              id="completion-trend-heading"
              className="text-base font-bold text-[#0F172A]"
            >
              14-Day Completion Trend
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B]">
              {summary.completionTrend[0]?.date} to{' '}
              {
                summary.completionTrend[summary.completionTrend.length - 1]
                  ?.date
              }{' '}
              ({summary.timezone || businessTimezone})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            {selectedBucket ? (
              <span className="tabular-nums rounded-md border border-[#DCE2EA] bg-[#F8FAFC] px-2.5 py-1 font-medium text-[#334155]">
                Selected{' '}
                <strong className="font-mono text-[#0F172A]">
                  {selectedBucket.date}
                </strong>
                : {selectedBucket.count} completed
              </span>
            ) : null}
            <span className="tabular-nums font-semibold text-[#0F172A]">
              14-day total: {total14DayCompleted}
            </span>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-7 gap-2 md:grid-cols-14">
          {summary.completionTrend.map((bucket) => {
            const heightPct =
              bucket.count > 0
                ? Math.max(
                    16,
                    Math.round((bucket.count / maxDailyCompleted) * 100),
                  )
                : 0;
            const isToday = bucket.date === summary.todayDate;
            const isFocused = selectedBucket?.date === bucket.date;

            return (
              <button
                key={bucket.date}
                type="button"
                data-testid="completion-day-bucket"
                data-date={bucket.date}
                data-count={String(bucket.count)}
                onClick={() => setFocusedBucketDate(bucket.date)}
                onFocus={() => setFocusedBucketDate(bucket.date)}
                aria-label={`${bucket.date}: ${bucket.count} completed job${bucket.count === 1 ? '' : 's'}`}
                className={cn(
                  'group flex flex-col items-center rounded-lg p-1 text-center transition-colors focus-visible:outline-2',
                  isFocused
                    ? 'bg-[#EFF6FF] ring-1 ring-[#BFDBFE]'
                    : 'hover:bg-[#F8FAFC]',
                )}
              >
                <span className="tabular-nums font-mono text-[11px] font-semibold text-[#334155]">
                  {bucket.count}
                </span>
                <div className="mt-1.5 flex h-24 w-full items-end justify-center rounded-md bg-[#F1F5F9] p-1">
                  {bucket.count > 0 ? (
                    <div
                      style={{ height: `${heightPct}%` }}
                      className={cn(
                        'w-full max-w-6 rounded-sm transition-[height,background-color] duration-300',
                        isToday
                          ? 'bg-[#15803D]'
                          : 'bg-[#1D4ED8] group-hover:bg-[#1E40AF]',
                      )}
                    />
                  ) : (
                    <div className="h-1 w-4 rounded-full bg-[#CBD5E1]" />
                  )}
                </div>
                <span
                  className={cn(
                    'tabular-nums mt-1.5 font-mono text-[10px]',
                    isToday
                      ? 'font-bold text-[#15803D]'
                      : 'text-[#64748B]',
                  )}
                >
                  {bucket.date.slice(5)}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
