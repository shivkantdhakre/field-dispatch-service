'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  FilePlus2,
  History,
  MessageSquare,
  Package,
  Pencil,
  RefreshCw,
  RotateCcw,
  Truck,
  UserCheck,
  UserMinus,
  UserRoundCog,
  Wrench,
} from 'lucide-react';
import { NoTimelineIllustration } from '@/components/illustrations/DispatchVisuals';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDateTimeInBusinessTz } from '@/lib/datetime';
import type {
  JobEventRecord,
  PaginatedJobEventsResponse,
} from '@/lib/types';
import { cn } from '@/lib/utils';

const PAGE_SIZE = 25;

const STATUS_LABELS: Record<string, string> = {
  UNASSIGNED: 'Unassigned',
  ASSIGNED: 'Assigned',
  EN_ROUTE: 'En Route',
  ON_SITE: 'On Site',
  COMPLETED: 'Completed',
};

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function extractErrorMessage(payload: unknown, fallback: string): string {
  if (payload && typeof payload === 'object' && 'message' in payload) {
    const raw = (payload as { message?: string | string[] }).message;
    if (Array.isArray(raw)) return raw.join(', ');
    if (typeof raw === 'string' && raw.trim()) return raw;
  }
  return fallback;
}

function formatStatusName(value: string | null): string {
  if (!value) return '—';
  return STATUS_LABELS[value] ?? value;
}

function getEventPresentation(
  event: JobEventRecord,
  businessTimezone: string,
): {
  label: string;
  badgeClass: string;
  detail: string | null;
  Icon: typeof History;
} {
  const meta = event.metadata ?? {};

  switch (event.eventType) {
    case 'JOB_CREATED': {
      const customer = asString(meta.customerName);
      const priority = asString(meta.priority);
      const startIso = asString(meta.scheduledStartAt);
      const parts: string[] = [];
      if (customer) parts.push(`Customer: ${customer}`);
      if (priority) parts.push(`Priority: ${priority}`);
      if (startIso) {
        parts.push(
          `Scheduled: ${formatDateTimeInBusinessTz(startIso, businessTimezone)}`,
        );
      }
      return {
        label: 'Job created',
        badgeClass: 'border-[#CBD5E1] bg-[#F1F5F9] text-[#334155]',
        detail: parts.length > 0 ? parts.join(' · ') : null,
        Icon: FilePlus2,
      };
    }
    case 'JOB_UPDATED': {
      const scheduleChanged = meta.scheduleChanged === true;
      const changedFields = Array.isArray(meta.changedFields)
        ? meta.changedFields.filter(
            (field): field is string => typeof field === 'string',
          )
        : [];
      const versionNote =
        scheduleChanged &&
        asNumber(meta.previousScheduleVersion) !== null &&
        asNumber(meta.newScheduleVersion) !== null
          ? ` (Schedule v${meta.previousScheduleVersion} → v${meta.newScheduleVersion})`
          : '';
      return {
        label: scheduleChanged
          ? 'Schedule & details updated'
          : 'Job details updated',
        badgeClass: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]',
        detail:
          changedFields.length > 0
            ? `Updated: ${changedFields.join(', ')}${versionNote}`
            : null,
        Icon: Pencil,
      };
    }
    case 'JOB_ARCHIVED':
      return {
        label: 'Job archived',
        badgeClass: 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]',
        detail: 'Moved to archived queue.',
        Icon: Archive,
      };
    case 'JOB_RESTORED':
      return {
        label: 'Job restored',
        badgeClass: 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]',
        detail: 'Returned to active dispatch queue.',
        Icon: RotateCcw,
      };
    case 'TECHNICIAN_ASSIGNED': {
      const techName = asString(meta.technicianName);
      const isReassign = meta.reason === 'reassignment';
      const prevTech = asString(meta.reassignedFromTechnicianName);
      if (isReassign) {
        return {
          label: 'Technician reassigned',
          badgeClass: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]',
          detail: techName
            ? prevTech
              ? `Assigned ${techName} (replacing ${prevTech})`
              : `Assigned ${techName}`
            : null,
          Icon: UserRoundCog,
        };
      }
      return {
        label: 'Technician assigned',
        badgeClass: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]',
        detail: techName ? `Assigned ${techName}` : null,
        Icon: UserCheck,
      };
    }
    case 'TECHNICIAN_UNASSIGNED': {
      const techName = asString(meta.technicianName);
      const isReassign = meta.reason === 'reassignment';
      const nextTech = asString(meta.reassignedToTechnicianName);
      if (isReassign) {
        return {
          label: 'Technician unassigned (reassignment)',
          badgeClass: 'border-[#B6C8E2] bg-[#F5F8FD] text-[#475569]',
          detail: techName
            ? nextTech
              ? `Removed ${techName} in favor of ${nextTech}`
              : `Removed ${techName}`
            : null,
          Icon: UserMinus,
        };
      }
      return {
        label: 'Technician unassigned',
        badgeClass: 'border-[#B6C8E2] bg-[#F5F8FD] text-[#475569]',
        detail: techName ? `Removed ${techName}` : null,
        Icon: UserMinus,
      };
    }
    case 'STATUS_CHANGED': {
      const isEnRoute = event.newStatus === 'EN_ROUTE';
      const isOnSite = event.newStatus === 'ON_SITE';
      const label = isEnRoute
        ? 'Technician started travel'
        : isOnSite
          ? 'Technician arrived on site'
          : 'Status updated';
      return {
        label,
        badgeClass: isOnSite
          ? 'border-[#99F6E4] bg-[#F0FDFA] text-[#0F766E]'
          : 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]',
        detail: `${formatStatusName(event.previousStatus)} → ${formatStatusName(
          event.newStatus,
        )}`,
        Icon: isOnSite ? Wrench : Truck,
      };
    }
    case 'PART_RECORDED': {
      const partName =
        typeof meta.partName === 'string' ? meta.partName : 'Part';
      const qty = typeof meta.quantity === 'string' ? meta.quantity : '';
      return {
        label: 'Part recorded',
        badgeClass: 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]',
        detail: qty ? `${partName} — Qty ${qty}` : partName,
        Icon: Package,
      };
    }
    case 'NOTE_ADDED':
      return {
        label: 'Note added',
        badgeClass: 'border-[#CBD5E1] bg-[#F1F5F9] text-[#334155]',
        detail: typeof meta.note === 'string' ? meta.note : null,
        Icon: MessageSquare,
      };
    case 'JOB_COMPLETED': {
      const completionNote = asString(meta.completionNote);
      return {
        label: 'Job completed',
        badgeClass: 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]',
        detail: completionNote ? `Completion note: ${completionNote}` : null,
        Icon: CheckCircle2,
      };
    }
    case 'SCHEDULE_CHANGED':
      return {
        label: 'Schedule updated',
        badgeClass: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]',
        detail: null,
        Icon: Pencil,
      };
    default:
      return {
        label: 'Activity recorded',
        badgeClass: 'border-[#B6C8E2] bg-[#F5F8FD] text-[#475569]',
        detail: null,
        Icon: History,
      };
  }
}

export function JobTimelinePanel({
  jobId,
  businessTimezone,
  refreshSignal,
}: {
  jobId: string;
  businessTimezone: string;
  refreshSignal: number;
}) {
  const [events, setEvents] = useState<JobEventRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadOlderError, setLoadOlderError] = useState<string | null>(null);

  const loadPage = useCallback(
    async (targetPage: number, mode: 'replace' | 'append') => {
      if (mode === 'replace') {
        setIsInitialLoading(true);
        setLoadError(null);
      } else {
        setIsLoadingOlder(true);
        setLoadOlderError(null);
      }

      try {
        const res = await fetch(
          `/api/jobs/${jobId}/events?page=${targetPage}&pageSize=${PAGE_SIZE}`,
          { cache: 'no-store' },
        );
        const payload = (await res.json().catch(() => null)) as unknown;
        if (!res.ok) {
          const msg = extractErrorMessage(
            payload,
            'Unable to load immutable timeline.',
          );
          if (mode === 'replace') setLoadError(msg);
          else setLoadOlderError(msg);
          return;
        }

        const data = payload as PaginatedJobEventsResponse;
        setEvents((prev) => {
          const combined =
            mode === 'replace' ? data.data : [...prev, ...data.data];
          const byId = new Map<string, JobEventRecord>();
          for (const item of combined) {
            byId.set(item.id, item);
          }
          return Array.from(byId.values()).sort(
            (a, b) => b.eventSequence - a.eventSequence,
          );
        });
        setTotal(data.meta.total);
        setPage(data.meta.page);
        setTotalPages(data.meta.totalPages);
      } catch {
        const msg = 'Network error while loading job timeline.';
        if (mode === 'replace') setLoadError(msg);
        else setLoadOlderError(msg);
      } finally {
        setIsInitialLoading(false);
        setIsLoadingOlder(false);
      }
    },
    [jobId],
  );

  useEffect(() => {
    void loadPage(1, 'replace');
  }, [loadPage, refreshSignal]);

  const hasOlder = page < totalPages;

  return (
    <section
      aria-labelledby="immutable-timeline-heading"
      className="fsd-surface p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2
            id="immutable-timeline-heading"
            className="text-base font-bold text-[#0B1D3A]"
          >
            Immutable Timeline ({total})
          </h2>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Append-only audit log ordered newest first by sequence
          </p>
        </div>

        <Button
          variant="secondary"
          size="xs"
          onClick={() => void loadPage(1, 'replace')}
          disabled={isInitialLoading || isLoadingOlder}
        >
          <RefreshCw
            className={cn('h-3 w-3', isInitialLoading && 'animate-spin')}
            aria-hidden="true"
          />
          <span>Refresh</span>
        </Button>
      </div>

      <div className="mt-4">
        {isInitialLoading ? (
          <div className="space-y-2.5" aria-busy="true">
            <Skeleton className="h-16 w-full rounded-xl" />
            <Skeleton className="h-16 w-full rounded-xl" />
            <Skeleton className="h-16 w-full rounded-xl" />
          </div>
        ) : loadError ? (
          <div
            role="alert"
            className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-4 text-xs text-[#B91C1C]"
          >
            <p className="font-medium">{loadError}</p>
            <Button
              variant="dangerOutline"
              size="xs"
              onClick={() => void loadPage(1, 'replace')}
              className="mt-2 bg-white"
            >
              Retry
            </Button>
          </div>
        ) : events.length === 0 ? (
          <div className="flex flex-col items-center rounded-xl border border-dashed border-[#B6C8E2] bg-[#F5F8FD] p-6 text-center">
            <NoTimelineIllustration />
            <p className="mt-2 text-xs font-semibold text-[#475569]">
              No timeline events recorded yet.
            </p>
          </div>
        ) : (
          <ol className="relative space-y-3 border-l border-[#DCE6F5] ml-2.5 pl-4">
            {events.map((ev) => {
              const info = getEventPresentation(ev, businessTimezone);
              const Icon = info.Icon;
              return (
                <li key={ev.id} className="relative">
                  <span
                    className="absolute -left-[25px] top-3 flex h-4 w-4 items-center justify-center rounded-full border border-[#CBD5E1] bg-white text-[#1D4ED8]"
                    aria-hidden="true"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-[#1D4ED8]" />
                  </span>

                  <div className="rounded-lg bg-[#F5F8FD] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold text-[#64748B]">
                          #{ev.eventSequence}
                        </span>
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold',
                            info.badgeClass,
                          )}
                        >
                          <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
                          {info.label}
                        </span>
                        {ev.previousStatus && ev.newStatus && ev.previousStatus !== ev.newStatus ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-[#334155]">
                            {ev.previousStatus} → {ev.newStatus}
                          </span>
                        ) : null}
                      </div>
                      <span className="tabular-nums text-[11px] text-[#64748B]">
                        {formatDateTimeInBusinessTz(
                          ev.createdAt,
                          businessTimezone,
                        )}
                      </span>
                    </div>

                    {info.detail ? (
                      <p className="overflow-wrap-anywhere mt-2 whitespace-pre-wrap text-xs font-medium text-[#0B1D3A]">
                        {info.detail}
                      </p>
                    ) : null}

                    <p className="mt-1.5 text-[11px] text-[#64748B]">
                      Actor: <span className="font-medium text-[#334155]">{ev.actor.name}</span>
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {loadOlderError ? (
        <div
          role="alert"
          className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#B91C1C]"
        >
          <span>{loadOlderError}</span>
          <Button
            variant="dangerOutline"
            size="xs"
            onClick={() => void loadPage(page + 1, 'append')}
            className="bg-white"
          >
            Retry
          </Button>
        </div>
      ) : null}

      {hasOlder ? (
        <div className="mt-4 flex justify-center">
          <Button
            variant="secondary"
            size="sm"
            disabled={isLoadingOlder}
            onClick={() => void loadPage(page + 1, 'append')}
          >
            {isLoadingOlder ? 'Loading…' : 'Load older events'}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
