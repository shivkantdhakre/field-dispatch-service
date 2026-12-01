'use client';

import { useCallback, useEffect, useState } from 'react';
import { formatDateTimeInBusinessTz } from '@/lib/datetime';
import type {
  ApiErrorBody,
  JobEventRecord,
  JobStatus,
  PaginatedJobEventsResponse,
} from '@/lib/types';
import { extractErrorMessage } from './ConflictAlert';

const PAGE_SIZE = 25;

const STATUS_LABELS: Record<JobStatus, string> = {
  UNASSIGNED: 'Unassigned',
  ASSIGNED: 'Assigned',
  EN_ROUTE: 'En Route',
  ON_SITE: 'On Site',
  COMPLETED: 'Completed',
};

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

interface FormattedTimelineItem {
  title: string;
  detail: string | null;
  badgeClass: string;
}

function formatTimelineEvent(
  event: JobEventRecord,
  businessTimezone: string,
): FormattedTimelineItem {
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
        title: 'Job created',
        detail: parts.length > 0 ? parts.join(' · ') : null,
        badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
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
        title: scheduleChanged ? 'Schedule & details updated' : 'Job details updated',
        detail:
          changedFields.length > 0
            ? `Updated: ${changedFields.join(', ')}${versionNote}`
            : null,
        badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
      };
    }

    case 'JOB_ARCHIVED': {
      return {
        title: 'Job archived',
        detail: 'Moved to archived queue.',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
      };
    }

    case 'JOB_RESTORED': {
      return {
        title: 'Job restored',
        detail: 'Returned to active dispatch queue.',
        badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      };
    }

    case 'TECHNICIAN_ASSIGNED': {
      const techName = asString(meta.technicianName);
      const isReassign = meta.reason === 'reassignment';
      const prevTech = asString(meta.reassignedFromTechnicianName);
      if (isReassign) {
        return {
          title: 'Technician reassigned',
          detail: techName
            ? prevTech
              ? `Assigned ${techName} (replacing ${prevTech})`
              : `Assigned ${techName}`
            : null,
          badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
        };
      }
      return {
        title: 'Technician assigned',
        detail: techName ? `Assigned ${techName}` : null,
        badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
      };
    }

    case 'TECHNICIAN_UNASSIGNED': {
      const techName = asString(meta.technicianName);
      const isReassign = meta.reason === 'reassignment';
      const nextTech = asString(meta.reassignedToTechnicianName);
      if (isReassign) {
        return {
          title: 'Technician unassigned (reassignment)',
          detail: techName
            ? nextTech
              ? `Removed ${techName} in favor of ${nextTech}`
              : `Removed ${techName}`
            : null,
          badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
        };
      }
      return {
        title: 'Technician unassigned',
        detail: techName ? `Removed ${techName}` : null,
        badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
      };
    }

    case 'STATUS_CHANGED': {
      const prevLabel = event.previousStatus
        ? STATUS_LABELS[event.previousStatus]
        : null;
      const nextLabel = event.newStatus ? STATUS_LABELS[event.newStatus] : null;
      let title = 'Status updated';
      if (event.newStatus === 'EN_ROUTE') {
        title = 'Technician started travel';
      } else if (event.newStatus === 'ON_SITE') {
        title = 'Technician arrived on site';
      }
      const detail =
        prevLabel && nextLabel
          ? `${prevLabel} → ${nextLabel}`
          : nextLabel
            ? `Status: ${nextLabel}`
            : null;
      return {
        title,
        detail,
        badgeClass: 'bg-cyan-50 text-cyan-800 border-cyan-200',
      };
    }

    case 'PART_RECORDED': {
      const partName = asString(meta.partName);
      const qty = asString(meta.quantity);
      return {
        title: 'Part recorded',
        detail:
          partName && qty
            ? `${partName} — Qty ${qty}`
            : partName
              ? partName
              : null,
        badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
      };
    }

    case 'NOTE_ADDED': {
      const noteText = asString(meta.note);
      return {
        title: 'Note added',
        detail: noteText,
        badgeClass: 'bg-slate-100 text-slate-800 border-slate-200',
      };
    }

    case 'JOB_COMPLETED': {
      const completionNote = asString(meta.completionNote);
      return {
        title: 'Job completed',
        detail: completionNote ? `Completion note: ${completionNote}` : null,
        badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      };
    }

    case 'SCHEDULE_CHANGED': {
      return {
        title: 'Schedule updated',
        detail: null,
        badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
      };
    }

    default:
      return {
        title: 'Activity recorded',
        detail: null,
        badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
      };
  }
}

interface JobTimelinePanelProps {
  jobId: string;
  businessTimezone: string;
  refreshTrigger: number;
}

export function JobTimelinePanel({
  jobId,
  businessTimezone,
  refreshTrigger,
}: JobTimelinePanelProps) {
  const [events, setEvents] = useState<JobEventRecord[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fetchEventsPage = useCallback(
    async (targetPage: number, append: boolean) => {
      if (append) {
        setIsLoadingMore(true);
      } else {
        setIsLoading(true);
      }
      setErrorMessage(null);

      try {
        const response = await fetch(
          `/api/jobs/${jobId}/events?page=${targetPage}&pageSize=${PAGE_SIZE}`,
          { cache: 'no-store' },
        );

        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as ApiErrorBody | null;
          throw new Error(
            extractErrorMessage(body, 'Failed to load job timeline.'),
          );
        }

        const payload = (await response.json()) as PaginatedJobEventsResponse;
        setPage(payload.meta.page);
        setTotal(payload.meta.total);
        setTotalPages(payload.meta.totalPages);

        setEvents((prev) => {
          const combined = append ? [...prev, ...payload.data] : payload.data;
          const byId = new Map<string, JobEventRecord>();
          for (const item of combined) {
            byId.set(item.id, item);
          }
          return Array.from(byId.values()).sort(
            (a, b) => b.eventSequence - a.eventSequence,
          );
        });
      } catch (error) {
        setErrorMessage(
          error instanceof Error
            ? error.message
            : 'Unable to load job timeline.',
        );
      } finally {
        setIsLoading(false);
        setIsLoadingMore(false);
      }
    },
    [jobId],
  );

  useEffect(() => {
    void fetchEventsPage(1, false);
  }, [fetchEventsPage, refreshTrigger]);

  const hasMore = page < totalPages;

  return (
    <section
      aria-labelledby="timeline-heading"
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2
            id="timeline-heading"
            className="text-sm font-semibold uppercase tracking-wider text-slate-500"
          >
            Immutable Timeline ({total})
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Append-only audit history ordered deterministically by event
            sequence (newest first).
          </p>
        </div>

        <button
          type="button"
          disabled={isLoading || isLoadingMore}
          onClick={() => void fetchEventsPage(1, false)}
          className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          Refresh
        </button>
      </div>

      {isLoading ? (
        <p className="text-sm text-slate-500">Loading timeline events...</p>
      ) : errorMessage ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={() => void fetchEventsPage(1, false)}
            className="rounded-md border border-rose-300 bg-white px-3 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-100"
          >
            Retry
          </button>
        </div>
      ) : events.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-sm text-slate-600">
          No timeline events recorded yet.
        </div>
      ) : (
        <div className="space-y-3">
          {events.map((event) => {
            const formatted = formatTimelineEvent(event, businessTimezone);
            return (
              <article
                key={event.id}
                className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-500">
                      #{event.eventSequence}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${formatted.badgeClass}`}
                    >
                      {formatted.title}
                    </span>
                  </div>
                  <span className="text-xs text-slate-500">
                    {formatDateTimeInBusinessTz(
                      event.createdAt,
                      businessTimezone,
                    )}
                  </span>
                </div>

                {formatted.detail ? (
                  <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800">
                    {formatted.detail}
                  </p>
                ) : null}

                <p className="mt-1.5 text-xs text-slate-500">
                  Actor:{' '}
                  <span className="font-medium text-slate-700">
                    {event.actor.name}
                  </span>
                </p>
              </article>
            );
          })}

          {hasMore ? (
            <div className="pt-2">
              <button
                type="button"
                disabled={isLoadingMore}
                onClick={() => void fetchEventsPage(page + 1, true)}
                className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {isLoadingMore ? 'Loading older events...' : 'Load older events'}
              </button>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
