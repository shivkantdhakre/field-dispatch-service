'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { notifyLateAlertsChanged } from '@/lib/alerts-events';
import { formatScheduledWindow } from '@/lib/datetime';
import type {
  ApiErrorBody,
  DismissLateAlertResponse,
  LateAlertItem,
  PaginatedLateAlertsResponse,
} from '@/lib/types';
import { extractErrorMessage } from './ConflictAlert';
import { PriorityBadge, StatusBadge } from './JobBadges';

interface LateAlertsClientProps {
  businessTimezone: string;
}

const PAGE_SIZE = 15;

function formatOverdueDuration(
  overdueMinutes: number,
  overdueSeconds: number,
): string {
  if (overdueMinutes < 1) {
    return overdueSeconds <= 0 ? 'Just now (0m overdue)' : '< 1 min overdue';
  }
  if (overdueMinutes < 60) {
    return `${overdueMinutes} min overdue`;
  }
  const hours = Math.floor(overdueMinutes / 60);
  const mins = overdueMinutes % 60;
  return mins > 0 ? `${hours}h ${mins}m overdue` : `${hours}h overdue`;
}

export function LateAlertsClient({ businessTimezone }: LateAlertsClientProps) {
  const [page, setPage] = useState(1);
  const [alertsData, setAlertsData] =
    useState<PaginatedLateAlertsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [dismissingJobId, setDismissingJobId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const loadAlerts = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(PAGE_SIZE),
      });
      const response = await fetch(`/api/late-alerts?${params.toString()}`, {
        cache: 'no-store',
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as ApiErrorBody | null;
        throw new Error(
          extractErrorMessage(body, 'Failed to load running-late alerts'),
        );
      }

      const payload = (await response.json()) as PaginatedLateAlertsResponse;
      if (page > 1 && payload.data.length === 0 && payload.meta.total > 0) {
        setPage((prev) => Math.max(1, prev - 1));
        return;
      }
      setAlertsData(payload);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Unable to load running-late alerts',
      );
    } finally {
      setIsLoading(false);
    }
  }, [page]);

  useEffect(() => {
    void loadAlerts();
  }, [loadAlerts]);

  async function handleDismiss(alert: LateAlertItem) {
    if (dismissingJobId) {
      return;
    }

    setDismissingJobId(alert.jobId);
    setFeedback(null);

    try {
      const response = await fetch(`/api/late-alerts/${alert.jobId}/dismiss`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scheduleVersion: alert.scheduleVersion }),
      });

      const body = (await response.json().catch(() => null)) as
        | DismissLateAlertResponse
        | ApiErrorBody
        | null;

      if (response.status === 409) {
        const msg = extractErrorMessage(
          body as ApiErrorBody | null,
          'Alert state changed before dismissal. Refreshed latest alerts.',
        );
        setFeedback({ type: 'error', message: msg });
        await loadAlerts();
        notifyLateAlertsChanged();
        return;
      }

      if (!response.ok) {
        throw new Error(
          extractErrorMessage(
            body as ApiErrorBody | null,
            'Failed to dismiss late alert',
          ),
        );
      }

      setAlertsData((prev) => {
        if (!prev) {
          return prev;
        }
        const nextTotal = Math.max(0, prev.meta.total - 1);
        return {
          ...prev,
          data: prev.data.filter((item) => item.jobId !== alert.jobId),
          meta: {
            ...prev.meta,
            total: nextTotal,
            totalPages:
              nextTotal === 0 ? 0 : Math.ceil(nextTotal / prev.meta.pageSize),
          },
        };
      });

      setFeedback({
        type: 'success',
        message: `Dismissed late alert for ${alert.jobReference} (${alert.customerName}, Schedule v${alert.scheduleVersion}).`,
      });
      notifyLateAlertsChanged();
      await loadAlerts();
    } catch (error) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to dismiss late alert',
      });
    } finally {
      setDismissingJobId(null);
    }
  }

  const alerts = alertsData?.data ?? [];
  const total = alertsData?.meta.total ?? 0;
  const totalPages = alertsData?.meta.totalPages ?? 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Running-Late Alerts
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Non-archived, non-completed jobs whose derived scheduled end time (
            {businessTimezone}) has passed without a dismissal for the current
            schedule version.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              notifyLateAlertsChanged();
              void loadAlerts();
            }}
            disabled={isLoading}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {isLoading ? 'Refreshing...' : 'Refresh'}
          </button>
          <Link
            href="/dashboard"
            className="rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Dashboard
          </Link>
        </div>
      </div>

      {feedback ? (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`rounded-lg border px-4 py-3 text-sm ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {feedback.message}
        </div>
      ) : null}

      {isLoading && !alertsData ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Loading late alerts...
        </div>
      ) : errorMessage ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800"
        >
          <p className="font-semibold">{errorMessage}</p>
          <button
            type="button"
            onClick={() => void loadAlerts()}
            className="mt-3 rounded-md border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
          >
            Retry
          </button>
        </div>
      ) : alerts.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <p className="text-base font-semibold text-slate-800">
            No active running-late alerts
          </p>
          <p className="mt-1 text-sm text-slate-500">
            All eligible active jobs are within their scheduled windows or have
            been dismissed for their current schedule version.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-3">
            {alerts.map((alert) => {
              const isDismissing = dismissingJobId === alert.jobId;
              return (
                <article
                  key={`${alert.jobId}-v${alert.scheduleVersion}`}
                  data-testid={`late-alert-card-${alert.jobId}`}
                  className="flex flex-col gap-4 rounded-xl border border-rose-200 bg-white p-5 shadow-sm sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-600">
                        {alert.jobReference}
                      </span>
                      <PriorityBadge priority={alert.priority} />
                      <StatusBadge status={alert.status} />
                      <span className="rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-800">
                        {formatOverdueDuration(
                          alert.overdueMinutes,
                          alert.overdueSeconds,
                        )}
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                        Schedule v{alert.scheduleVersion}
                      </span>
                    </div>

                    <div>
                      <Link
                        href={`/jobs/${alert.jobId}`}
                        className="text-base font-semibold text-slate-900 hover:text-sky-700 hover:underline"
                      >
                        {alert.customerName}
                      </Link>
                      <p className="text-sm text-slate-600">
                        {alert.siteAddress}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-600">
                      <span>
                        <span className="font-medium text-slate-500">
                          Scheduled window:
                        </span>{' '}
                        {formatScheduledWindow(
                          alert.scheduledStartAt,
                          alert.estimatedDurationMinutes,
                          businessTimezone,
                        )}
                      </span>
                      <span>
                        <span className="font-medium text-slate-500">
                          Technicians:
                        </span>{' '}
                        {alert.assignedTechnicians.length > 0
                          ? alert.assignedTechnicians
                              .map((tech) => tech.name)
                              .join(', ')
                          : 'Unassigned'}
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <Link
                      href={`/jobs/${alert.jobId}`}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      View Job
                    </Link>
                    <button
                      type="button"
                      disabled={dismissingJobId !== null}
                      onClick={() => void handleDismiss(alert)}
                      className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-900 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isDismissing ? 'Dismissing...' : 'Dismiss'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
            <div>
              Active alerts: <span className="font-semibold">{total}</span>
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
    </div>
  );
}
