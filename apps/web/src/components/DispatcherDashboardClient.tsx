'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { notifyLateAlertsChanged } from '@/lib/alerts-events';
import type { DashboardSummaryResponse, JobStatus } from '@/lib/types';
import { DailyCsvExportControl } from './DailyCsvExportControl';

interface DispatcherDashboardClientProps {
  userName: string;
  businessTimezone: string;
}

const STATUS_META: Record<
  JobStatus,
  { label: string; barClass: string; badgeClass: string }
> = {
  UNASSIGNED: {
    label: 'Unassigned',
    barClass: 'bg-slate-500',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-200',
  },
  ASSIGNED: {
    label: 'Assigned',
    barClass: 'bg-indigo-600',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  EN_ROUTE: {
    label: 'En Route',
    barClass: 'bg-amber-500',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  ON_SITE: {
    label: 'On Site',
    barClass: 'bg-cyan-600',
    badgeClass: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  },
  COMPLETED: {
    label: 'Completed',
    barClass: 'bg-emerald-600',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
};

function shortMonthDay(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) {
    return dateStr;
  }
  return `${parts[1]}-${parts[2]}`;
}

export function DispatcherDashboardClient({
  userName,
  businessTimezone,
}: DispatcherDashboardClientProps) {
  const [summary, setSummary] = useState<DashboardSummaryResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const response = await fetch('/api/dashboard/summary', {
        cache: 'no-store',
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          message?: string;
        } | null;
        throw new Error(body?.message || 'Failed to load dashboard metrics');
      }

      const data = (await response.json()) as DashboardSummaryResponse;
      setSummary(data);
      notifyLateAlertsChanged();
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Unable to load dashboard metrics',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const totalNonArchived = summary
    ? summary.statusBreakdown.reduce((acc, item) => acc + item.count, 0)
    : 0;

  const maxTechLoad = summary
    ? Math.max(1, ...summary.technicianWorkload.map((t) => t.activeJobCount))
    : 1;

  const totalTeamActiveAssignments = summary
    ? summary.technicianWorkload.reduce((acc, t) => acc + t.activeJobCount, 0)
    : 0;
  const avgTechLoad =
    summary && summary.technicianWorkload.length > 0
      ? totalTeamActiveAssignments / summary.technicianWorkload.length
      : 0;

  const maxDailyCompletions = summary
    ? Math.max(1, ...summary.completionTrend.map((d) => d.count))
    : 1;
  const total14DayCompletions = summary
    ? summary.completionTrend.reduce((acc, d) => acc + d.count, 0)
    : 0;

  return (
    <div className="space-y-6">
      {/* Header + quick links */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Dispatch Operations
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Signed in as <span className="font-medium">{userName}</span> ·
            Business timezone:{' '}
            <span className="font-medium">
              {summary?.timezone ?? businessTimezone}
            </span>
            {summary ? ` · Current local date: ${summary.todayDate}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/jobs"
            className="rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white hover:bg-slate-800"
          >
            All Jobs
          </Link>
          <Link
            href="/jobs/new"
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            Create Job
          </Link>
          <Link
            href="/technicians"
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            Technicians
          </Link>
          <Link
            href="/bulk-dispatch"
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            Bulk Dispatch
          </Link>
          <button
            type="button"
            onClick={() => void loadSummary()}
            disabled={isLoading}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {isLoading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      {/* Daily CSV export strip */}
      <section className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Daily Dispatch Sheet (CSV)
          </h2>
          <p className="text-xs text-slate-500">
            Export non-archived jobs scheduled on a business-local calendar date.
          </p>
        </div>
        <DailyCsvExportControl businessTimezone={businessTimezone} />
      </section>

      {isLoading && !summary ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Loading operational dashboard metrics...
        </div>
      ) : errorMessage && !summary ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800"
        >
          <p className="font-semibold">{errorMessage}</p>
          <button
            type="button"
            onClick={() => void loadSummary()}
            className="mt-3 rounded-md border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
          >
            Retry
          </button>
        </div>
      ) : summary ? (
        <>
          {errorMessage ? (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
            >
              <span>{errorMessage}</span>
              <button
                type="button"
                onClick={() => void loadSummary()}
                className="rounded border border-rose-300 bg-white px-2.5 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-100"
              >
                Retry
              </button>
            </div>
          ) : null}

          {/* KPI Cards */}
          <section
            aria-label="Operational KPIs"
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5"
          >
            <div
              data-testid="kpi-active-jobs"
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Active Jobs
              </p>
              <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900">
                {summary.kpis.activeJobs}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Non-archived, not completed
              </p>
            </div>

            <div
              data-testid="kpi-unassigned-jobs"
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Unassigned Jobs
              </p>
              <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900">
                {summary.kpis.unassignedJobs}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Non-archived in UNASSIGNED
              </p>
            </div>

            <div
              data-testid="kpi-in-progress"
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                In Progress
              </p>
              <p className="mt-2 text-3xl font-bold tabular-nums text-cyan-800">
                {summary.kpis.inProgressJobs}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Non-archived EN_ROUTE or ON_SITE
              </p>
            </div>

            <div
              data-testid="kpi-completed-today"
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Completed Today
              </p>
              <p className="mt-2 text-3xl font-bold tabular-nums text-emerald-700">
                {summary.kpis.completedToday}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                On {summary.todayDate} ({summary.timezone})
              </p>
            </div>

            <Link
              href="/alerts"
              data-testid="kpi-late-jobs"
              className={`block rounded-xl border p-4 shadow-sm transition ${
                summary.kpis.lateJobs > 0
                  ? 'border-rose-300 bg-rose-50 hover:bg-rose-100/80'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <p
                className={`text-xs font-semibold uppercase tracking-wider ${
                  summary.kpis.lateJobs > 0 ? 'text-rose-800' : 'text-slate-500'
                }`}
              >
                Late Jobs
              </p>
              <p
                className={`mt-2 text-3xl font-bold tabular-nums ${
                  summary.kpis.lateJobs > 0 ? 'text-rose-700' : 'text-slate-900'
                }`}
              >
                {summary.kpis.lateJobs}
              </p>
              <p
                className={`mt-1 text-xs ${
                  summary.kpis.lateJobs > 0 ? 'text-rose-700' : 'text-slate-500'
                }`}
              >
                Undismissed past scheduled end
              </p>
            </Link>
          </section>

          {/* Late Alert Summary Link */}
          <section
            aria-label="Late Alerts Summary"
            className={`flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
              summary.kpis.lateJobs > 0
                ? 'border-rose-200 bg-rose-50 text-rose-950'
                : 'border-emerald-200 bg-emerald-50 text-emerald-950'
            }`}
          >
            <div>
              <h2 className="text-sm font-semibold">
                {summary.kpis.lateJobs > 0
                  ? `${summary.kpis.lateJobs} running-late job${summary.kpis.lateJobs === 1 ? '' : 's'} require dispatcher review`
                  : 'All active job schedules are currently on track'}
              </h2>
              <p className="mt-0.5 text-xs opacity-85">
                Late eligibility checks PostgreSQL time against derived{' '}
                <code>scheduledStartAt + estimatedDurationMinutes</code> for
                non-archived, non-completed jobs without a dismissal for the
                current schedule version.
              </p>
            </div>
            <Link
              href="/alerts"
              className={`shrink-0 rounded-lg px-4 py-2 text-xs font-semibold shadow-sm ${
                summary.kpis.lateJobs > 0
                  ? 'bg-rose-700 text-white hover:bg-rose-800'
                  : 'border border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-100'
              }`}
            >
              {summary.kpis.lateJobs > 0 ? 'Review Late Alerts' : 'Open Alerts'}
            </Link>
          </section>

          {/* Status Breakdown + Technician Workload */}
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Status Breakdown */}
            <section
              aria-label="Operational Status Breakdown"
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900">
                  Status Breakdown
                </h2>
                <span className="text-xs text-slate-500">
                  {totalNonArchived} non-archived job
                  {totalNonArchived === 1 ? '' : 's'}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Excludes archived jobs across all lifecycle stages.
              </p>

              {/* Stacked bar */}
              <div className="mt-4 flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
                {totalNonArchived > 0
                  ? summary.statusBreakdown.map((item) => {
                      if (item.count === 0) {
                        return null;
                      }
                      const pct = (item.count / totalNonArchived) * 100;
                      return (
                        <div
                          key={item.status}
                          style={{ width: `${pct}%` }}
                          className={STATUS_META[item.status].barClass}
                          title={`${STATUS_META[item.status].label}: ${item.count}`}
                        />
                      );
                    })
                  : null}
              </div>

              <div className="mt-4 space-y-2.5">
                {summary.statusBreakdown.map((item) => {
                  const meta = STATUS_META[item.status];
                  const pct =
                    totalNonArchived > 0
                      ? Math.round((item.count / totalNonArchived) * 100)
                      : 0;

                  return (
                    <div
                      key={item.status}
                      data-testid={`status-breakdown-${item.status}`}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-sm"
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`inline-block h-2.5 w-2.5 rounded-full ${meta.barClass}`}
                        />
                        <span className="font-medium text-slate-800">
                          {meta.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 tabular-nums">
                        <span className="text-xs text-slate-500">{pct}%</span>
                        <span
                          className={`min-w-[2.25rem] rounded-md border px-2 py-0.5 text-center text-xs font-semibold ${meta.badgeClass}`}
                        >
                          {item.count}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Technician Workload */}
            <section
              aria-label="Technician Workload"
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900">
                  Technician Workload
                </h2>
                <span className="text-xs text-slate-500">
                  {summary.technicianWorkload.length} active technician
                  {summary.technicianWorkload.length === 1 ? '' : 's'}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Distinct active assigned jobs per technician (excludes
                completed and archived jobs).
              </p>

              {summary.technicianWorkload.length === 0 ? (
                <div className="mt-6 rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                  No active technicians configured yet.
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  {summary.technicianWorkload.map((tech) => {
                    const widthPct = Math.round(
                      (tech.activeJobCount / maxTechLoad) * 100,
                    );
                    const isElevatedRelative =
                      tech.activeJobCount > 0 &&
                      summary.technicianWorkload.length > 1 &&
                      tech.activeJobCount >= Math.max(2, avgTechLoad * 1.5);

                    return (
                      <div
                        key={tech.id}
                        data-testid={`tech-workload-${tech.id}`}
                        className="space-y-1.5 rounded-lg border border-slate-100 bg-slate-50/60 p-3"
                      >
                        <div className="flex items-center justify-between gap-2 text-sm">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-slate-900">
                              {tech.name}
                            </span>
                            {isElevatedRelative ? (
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-900">
                                Highest load
                              </span>
                            ) : null}
                          </div>
                          <span className="font-semibold tabular-nums text-slate-800">
                            {tech.activeJobCount} active job
                            {tech.activeJobCount === 1 ? '' : 's'}
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                          <div
                            style={{ width: `${widthPct}%` }}
                            className={`h-full rounded-full transition-all ${
                              isElevatedRelative ? 'bg-amber-500' : 'bg-sky-600'
                            }`}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* 14-Day Completion Trend */}
          <section
            aria-label="14-Day Completion Trend"
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-baseline sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  14-Day Completion Trend
                </h2>
                <p className="text-xs text-slate-500">
                  {summary.completionWindow.fromDate} to{' '}
                  {summary.completionWindow.toDate} ({summary.timezone}) ·
                  Grouped by job completion timestamp (<code>completedAt</code>)
                </p>
              </div>
              <div className="text-xs font-semibold text-slate-700">
                14-day total: {total14DayCompletions} completed job
                {total14DayCompletions === 1 ? '' : 's'}
              </div>
            </div>

            <div className="mt-5 overflow-x-auto">
              <div className="grid min-w-[640px] grid-cols-14 items-end gap-2 border-b border-slate-200 pb-3 pt-4">
                {summary.completionTrend.map((day) => {
                  const barHeightPct =
                    day.count === 0
                      ? 0
                      : Math.max(12, Math.round((day.count / maxDailyCompletions) * 100));
                  const isToday = day.date === summary.todayDate;

                  return (
                    <div
                      key={day.date}
                      data-testid="completion-day-bucket"
                      data-date={day.date}
                      data-count={day.count}
                      title={`${day.date}: ${day.count} completed`}
                      className="flex flex-col items-center gap-1.5"
                    >
                      <span className="text-xs font-semibold tabular-nums text-slate-700">
                        {day.count}
                      </span>
                      <div className="flex h-32 w-full items-end justify-center rounded-md bg-slate-50 px-1 py-1">
                        <div
                          style={{ height: `${barHeightPct}%` }}
                          className={`w-full max-w-[26px] rounded-t transition-all ${
                            day.count === 0
                              ? 'h-0 bg-transparent'
                              : isToday
                                ? 'bg-emerald-600'
                                : 'bg-sky-600'
                          }`}
                        />
                      </div>
                      <span
                        className={`text-[11px] tabular-nums ${
                          isToday
                            ? 'font-bold text-emerald-700'
                            : 'text-slate-500'
                        }`}
                      >
                        {shortMonthDay(day.date)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {total14DayCompletions === 0 ? (
              <p className="mt-3 text-xs text-slate-500">
                No jobs completed in this 14-day window yet.
              </p>
            ) : null}
          </section>
        </>
      ) : null}
    </div>
  );
}
