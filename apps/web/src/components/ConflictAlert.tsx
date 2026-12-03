'use client';

import Link from 'next/link';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { motion } from 'motion/react';
import { shortJobRef } from '@/components/JobBadges';
import { Button } from '@/components/ui/button';
import { formatScheduledWindow } from '@/lib/datetime';
import type { ApiErrorBody, ScheduleConflictDetail } from '@/lib/types';

export function extractConflictDetails(
  payload: unknown,
): { message: string; conflicts: ScheduleConflictDetail[] } {
  if (!payload || typeof payload !== 'object') {
    return {
      message: 'A scheduling conflict or state update prevented this change.',
      conflicts: [],
    };
  }

  const body = payload as ApiErrorBody;
  const message = Array.isArray(body.message)
    ? body.message.join(', ')
    : body.message || 'The schedule or job state changed before your save.';

  const conflicts = Array.isArray(body.conflicts)
    ? body.conflicts
    : body.conflict
      ? [body.conflict]
      : [];
  return { message, conflicts };
}

export function ConflictAlert({
  title,
  errorData,
  businessTimezone,
  onRefreshJob,
  isRefreshing = false,
}: {
  title: string;
  errorData: { message: string; conflicts: ScheduleConflictDetail[] };
  businessTimezone: string;
  onRefreshJob?: () => void;
  isRefreshing?: boolean;
}) {
  return (
    <motion.div
      role="alert"
      initial={{ opacity: 0, scale: 0.985 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
      className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-4 text-sm text-[#991B1B]"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle
          className="mt-0.5 h-4 w-4 shrink-0 text-[#B91C1C]"
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <p className="font-bold text-[#991B1B]">{title}</p>
          <p className="overflow-wrap-anywhere mt-1 text-sm leading-relaxed text-[#7F1D1D]">
            {errorData.message}
          </p>

          {onRefreshJob ? (
            <Button
              variant="dangerOutline"
              size="xs"
              onClick={onRefreshJob}
              disabled={isRefreshing}
              className="mt-3 bg-white"
            >
              <RefreshCw
                className={`h-3 w-3 ${isRefreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{isRefreshing ? 'Refreshing…' : 'Refresh job'}</span>
            </Button>
          ) : null}

          {errorData.conflicts.length > 0 ? (
            <ul className="mt-3 space-y-2 border-t border-[#FECACA] pt-3">
              {errorData.conflicts.map((conflict) => (
                <li
                  key={`${conflict.technicianId}-${conflict.conflictingJobId}`}
                  className="rounded-xl border border-[#FECACA] bg-white px-3 py-2 text-xs text-[#0B1D3A]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">
                      {conflict.technicianName}
                    </span>
                    <Link
                      href={`/jobs/${conflict.conflictingJobId}`}
                      className="font-mono font-semibold text-[#1D4ED8] hover:underline"
                    >
                      {shortJobRef(conflict.conflictingJobId)} ·{' '}
                      {conflict.conflictingCustomerName}
                    </Link>
                  </div>
                  <p className="tabular-nums mt-0.5 text-[#475569]">
                    Conflicting slot:{' '}
                    {formatScheduledWindow(
                      conflict.conflictingScheduledStartAt,
                      conflict.conflictingDurationMinutes,
                      businessTimezone,
                    )}{' '}
                    ({conflict.conflictingDurationMinutes} min)
                  </p>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </motion.div>
  );
}
