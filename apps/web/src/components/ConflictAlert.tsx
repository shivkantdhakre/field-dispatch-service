'use client';

import Link from 'next/link';
import { formatScheduledWindow } from '@/lib/datetime';
import type { ApiErrorBody } from '@/lib/types';

function shortRef(id: string): string {
  return `#${id.slice(0, 8).toUpperCase()}`;
}

export function extractErrorMessage(
  body: ApiErrorBody | null,
  fallback: string,
): string {
  if (!body?.message) {
    return fallback;
  }
  return Array.isArray(body.message) ? body.message.join(', ') : body.message;
}

export function ConflictAlert({
  error,
  businessTimezone,
  onRefresh,
  isRefreshing = false,
}: {
  error: ApiErrorBody | string;
  businessTimezone: string;
  onRefresh?: () => void;
  isRefreshing?: boolean;
}) {
  if (typeof error === 'string') {
    return (
      <div
        role="alert"
        className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
      >
        {error}
      </div>
    );
  }

  const conflicts =
    error.conflicts && error.conflicts.length > 0
      ? error.conflicts
      : error.conflict
        ? [error.conflict]
        : [];
  const headline = extractErrorMessage(error, 'Operation could not be completed.');

  return (
    <div
      role="alert"
      className="space-y-3 rounded-lg border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-900"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-semibold text-rose-950">
            {conflicts.length > 0 ? 'Scheduling Conflict' : 'Action Rejected'}
          </p>
          <p className="mt-0.5 text-rose-800">{headline}</p>
        </div>
        {onRefresh ? (
          <button
            type="button"
            disabled={isRefreshing}
            onClick={onRefresh}
            className="rounded-md border border-rose-300 bg-white px-2.5 py-1 text-xs font-semibold text-rose-900 hover:bg-rose-100 disabled:opacity-50"
          >
            {isRefreshing ? 'Refreshing...' : 'Refresh job'}
          </button>
        ) : null}
      </div>

      {conflicts.length > 0 ? (
        <ul className="space-y-2 border-t border-rose-200 pt-2">
          {conflicts.map((conflict) => (
            <li
              key={`${conflict.technicianId}-${conflict.conflictingJobId}`}
              className="rounded-md border border-rose-200 bg-white/80 p-2.5 text-xs text-slate-800"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">
                  {conflict.technicianName}
                </span>
                <Link
                  href={`/jobs/${conflict.conflictingJobId}`}
                  className="font-mono font-semibold text-sky-700 hover:underline"
                >
                  {shortRef(conflict.conflictingJobId)} ·{' '}
                  {conflict.conflictingCustomerName}
                </Link>
              </div>
              <p className="mt-1 text-slate-600">
                Scheduled:{' '}
                <span className="font-medium text-slate-800">
                  {formatScheduledWindow(
                    conflict.conflictingScheduledStartAt,
                    conflict.conflictingDurationMinutes,
                    businessTimezone,
                  )}
                </span>{' '}
                ({conflict.conflictingDurationMinutes} min)
              </p>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
