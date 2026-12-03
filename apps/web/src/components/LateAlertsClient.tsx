'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  BellOff,
  CalendarClock,
  CheckCircle2,
  MapPin,
  RefreshCw,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { NoAlertsIllustration } from '@/components/illustrations/DispatchVisuals';
import {
  PriorityBadge,
  StatusBadge,
  shortJobRef,
} from '@/components/JobBadges';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { notifyLateAlertsChanged } from '@/lib/alerts-events';
import { formatScheduledWindow } from '@/lib/datetime';
import type { LateAlertItem, PaginatedLateAlertsResponse } from '@/lib/types';
import { cn } from '@/lib/utils';

const PAGE_SIZE = 15;

function extractErrorMessage(payload: unknown, fallback: string): string {
  if (payload && typeof payload === 'object' && 'message' in payload) {
    const msg = (payload as { message?: string | string[] }).message;
    if (Array.isArray(msg)) return msg.join(', ');
    if (typeof msg === 'string' && msg.trim()) return msg;
  }
  return fallback;
}

function formatOverdueDuration(
  minutesLate: number,
  overdueSeconds?: number,
): string {
  if (minutesLate < 1) {
    return typeof overdueSeconds === 'number' && overdueSeconds > 0
      ? '< 1 min overdue'
      : 'Just now (0m overdue)';
  }
  if (minutesLate < 60) {
    return `${minutesLate} min overdue`;
  }
  const hours = Math.floor(minutesLate / 60);
  const remainder = minutesLate % 60;
  return remainder > 0 ? `${hours}h ${remainder}m overdue` : `${hours}h overdue`;
}

export function LateAlertsClient({
  businessTimezone,
}: {
  businessTimezone: string;
}) {
  const [page, setPage] = useState(1);
  const [alertsData, setAlertsData] =
    useState<PaginatedLateAlertsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [dismissingJobId, setDismissingJobId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const loadAlerts = useCallback(async (targetPage: number) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setErrorMessage(null);

    try {
      const response = await fetch(
        `/api/late-alerts?page=${targetPage}&pageSize=${PAGE_SIZE}`,
        {
          method: 'GET',
          cache: 'no-store',
          signal: controller.signal,
        },
      );
      const payload = (await response.json().catch(() => null)) as unknown;

      if (!response.ok) {
        setErrorMessage(
          extractErrorMessage(payload, 'Unable to load running-late alerts.'),
        );
        return;
      }

      const data = payload as PaginatedLateAlertsResponse;
      if (targetPage > 1 && data.data.length === 0 && data.meta.total > 0) {
        setPage((prev) => Math.max(1, prev - 1));
        return;
      }
      setAlertsData(data);
      notifyLateAlertsChanged();
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setErrorMessage('Network error while loading running-late alerts.');
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAlerts(page);
    return () => {
      abortRef.current?.abort();
    };
  }, [loadAlerts, page]);

  const handleDismiss = async (alert: LateAlertItem) => {
    if (dismissingJobId) {
      return;
    }
    setActionError(null);
    setActionNotice(null);
    setDismissingJobId(alert.jobId);

    try {
      const response = await fetch(
        `/api/late-alerts/${alert.jobId}/dismiss`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ scheduleVersion: alert.scheduleVersion }),
        },
      );
      const payload = (await response.json().catch(() => null)) as unknown;

      if (!response.ok) {
        const msg = extractErrorMessage(
          payload,
          'Unable to dismiss late alert.',
        );
        setActionError(msg);
        if (response.status === 409) {
          await loadAlerts(page);
        }
        return;
      }

      const message = `Dismissed alert for ${alert.customerName} (Schedule v${alert.scheduleVersion}).`;
      setActionNotice(message);
      toast.success(message);

      setAlertsData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          data: prev.data.filter(
            (item) =>
              !(
                item.jobId === alert.jobId &&
                item.scheduleVersion === alert.scheduleVersion
              ),
          ),
          meta: {
            ...prev.meta,
            total: Math.max(0, prev.meta.total - 1),
          },
        };
      });

      notifyLateAlertsChanged();

      if (alertsData && alertsData.data.length <= 1 && page > 1) {
        setPage((prev) => Math.max(1, prev - 1));
      } else {
        await loadAlerts(page);
      }
    } catch {
      setActionError('Network error while dismissing late alert.');
    } finally {
      setDismissingJobId(null);
    }
  };

  const alerts = alertsData?.data ?? [];
  const total = alertsData?.meta.total ?? 0;
  const totalPages = alertsData?.meta.totalPages ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#0B1D3A]">
            Running-Late Alerts
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            Active jobs past scheduled completion in {businessTimezone} without an
            active dismissal for their current schedule version.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="md"
            disabled={isLoading}
            onClick={() => void loadAlerts(page)}
          >
            <RefreshCw
              className={cn('h-3.5 w-3.5', isLoading && 'animate-spin')}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </Button>
          <Button asChild variant="primary" size="md">
            <Link href="/dashboard">
              <span>Dashboard</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </div>

      {actionNotice ? (
        <Alert variant="success" className="pl-10">
          <CheckCircle2 className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
          <AlertDescription className="overflow-wrap-anywhere mt-0 font-medium text-[#15803D]">
            {actionNotice}
          </AlertDescription>
        </Alert>
      ) : null}

      {actionError ? (
        <Alert variant="destructive" className="pl-10">
          <AlertTriangle className="h-4 w-4 text-[#B91C1C]" aria-hidden="true" />
          <AlertDescription className="overflow-wrap-anywhere mt-0 font-medium text-[#991B1B]">
            {actionError}
          </AlertDescription>
        </Alert>
      ) : null}

      {isLoading && !alertsData ? (
        <div className="space-y-3" aria-busy="true">
          {[1, 2].map((n) => (
            <Skeleton
              key={n}
              className="h-28 w-full rounded-2xl border border-[#DCE6F5] bg-white"
            />
          ))}
        </div>
      ) : errorMessage ? (
        <Alert variant="destructive" className="p-5 pl-11">
          <AlertTriangle className="h-4 w-4 text-[#B91C1C]" aria-hidden="true" />
          <AlertDescription className="mt-0 flex flex-col gap-3">
            <span className="font-semibold">{errorMessage}</span>
            <div>
              <Button
                variant="dangerOutline"
                size="sm"
                onClick={() => void loadAlerts(page)}
                className="bg-white"
              >
                Retry
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      ) : alerts.length === 0 ? (
        <div className="fsd-surface flex flex-col items-center p-10 text-center">
          <NoAlertsIllustration />
          <p className="mt-4 font-display text-lg font-extrabold text-[#0B1D3A]">
            No active running-late alerts
          </p>
          <p className="mt-1 max-w-md text-sm text-[#475569]">
            All active jobs are within schedule or dismissed for their current
            schedule version.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {alerts.map((alert) => {
            const isDismissing = dismissingJobId === alert.jobId;
            return (
              <article
                key={`${alert.jobId}-v${alert.scheduleVersion}`}
                data-testid={`late-alert-card-${alert.jobId}`}
                className="fsd-surface flex flex-col gap-4 border-[#FECACA] bg-white p-5 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[#475569]">
                      {shortJobRef(alert.jobId)}
                    </span>
                    <PriorityBadge priority={alert.priority} />
                    <StatusBadge status={alert.status} />
                    <Badge variant="danger" className="tabular-nums">
                      <AlertTriangle
                        className="h-3 w-3 shrink-0"
                        aria-hidden="true"
                      />
                      <span>
                        {formatOverdueDuration(
                          alert.overdueMinutes,
                          alert.overdueSeconds,
                        )}
                      </span>
                    </Badge>
                    <Badge variant="default" className="font-mono">
                      Schedule v{alert.scheduleVersion}
                    </Badge>
                  </div>

                  <div>
                    <h2 className="overflow-wrap-anywhere font-display text-lg font-extrabold text-[#0B1D3A]">
                      <Link
                        href={`/jobs/${alert.jobId}`}
                        className="hover:text-[#1D4ED8] hover:underline"
                      >
                        {alert.customerName}
                      </Link>
                    </h2>
                    <p className="mt-0.5 flex items-start gap-1.5 text-sm text-[#475569]">
                      <MapPin
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#64748B]"
                        aria-hidden="true"
                      />
                      <span className="overflow-wrap-anywhere">
                        {alert.siteAddress}
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-[#475569]">
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <CalendarClock
                        className="h-3.5 w-3.5 shrink-0 text-[#64748B]"
                        aria-hidden="true"
                      />
                      <span>
                        Window:{' '}
                        <strong className="font-semibold text-[#0B1D3A]">
                          {formatScheduledWindow(
                            alert.scheduledStartAt,
                            alert.estimatedDurationMinutes,
                            businessTimezone,
                          )}
                        </strong>
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Users
                        className="h-3.5 w-3.5 shrink-0 text-[#64748B]"
                        aria-hidden="true"
                      />
                      <span>
                        Technicians:{' '}
                        <strong className="overflow-wrap-anywhere font-semibold text-[#0B1D3A]">
                          {alert.assignedTechnicians.length > 0
                            ? alert.assignedTechnicians
                                .map((t) => t.name)
                                .join(', ')
                            : 'Unassigned'}
                        </strong>
                      </span>
                    </span>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/jobs/${alert.jobId}`}>View Job</Link>
                  </Button>
                  <Button
                    variant="dangerOutline"
                    size="sm"
                    disabled={dismissingJobId !== null}
                    onClick={() => void handleDismiss(alert)}
                    className="h-9"
                  >
                    <BellOff className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isDismissing ? 'Dismissing…' : 'Dismiss'}</span>
                  </Button>
                </div>
              </article>
            );
          })}

          <div className="fsd-surface flex flex-col gap-2 bg-[#F5F8FD] px-4 py-3 text-xs text-[#475569] sm:flex-row sm:items-center sm:justify-between">
            <div className="tabular-nums">
              Active alerts:{' '}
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
                onClick={() => setPage((prev) => Math.max(1, prev - 1))}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={totalPages === 0 || page >= totalPages || isLoading}
                onClick={() => setPage((prev) => prev + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
