'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CalendarClock, MapPin } from 'lucide-react';
import { NoJobsIllustration } from '@/components/illustrations/DispatchVisuals';
import {
  PriorityBadge,
  StatusBadge,
  shortJobRef,
} from '@/components/JobBadges';
import { Button } from '@/components/ui/Button';
import { formatScheduledWindow } from '@/lib/datetime';
import type { JobRecord, PaginatedJobsResponse } from '@/lib/types';

export function TechnicianDashboardClient({
  userName,
  businessTimezone,
}: {
  userName: string;
  businessTimezone: string;
}) {
  const [jobs, setJobs] = useState<JobRecord[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadMyJobs = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const response = await fetch('/api/my-jobs?page=1&pageSize=5', {
        method: 'GET',
        cache: 'no-store',
      });
      const payload = (await response.json().catch(() => null)) as
        | PaginatedJobsResponse
        | { message?: string }
        | null;

      if (!response.ok) {
        const msg =
          payload && 'message' in payload && typeof payload.message === 'string'
            ? payload.message
            : 'Unable to load your assigned jobs.';
        setErrorMessage(msg);
        return;
      }

      const list = payload as PaginatedJobsResponse;
      setJobs(list.data);
      setTotal(list.meta.total);
    } catch {
      setErrorMessage('Network error while loading your assigned jobs.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMyJobs();
  }, [loadMyJobs]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">
            Field Workspace
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            Signed in as{' '}
            <strong className="font-semibold text-[#0F172A]">{userName}</strong>{' '}
            · Assigned schedule ({businessTimezone})
          </p>
        </div>
        <Link
          href="/my-jobs"
          className="fsd-interactive-btn inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-[#0E1726] px-4 text-sm font-semibold text-white hover:bg-[#18263D]"
        >
          <span>View My Jobs</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      <section
        aria-labelledby="my-active-jobs-heading"
        className="fsd-surface p-5 sm:p-6"
      >
        <div className="flex items-center justify-between gap-3">
          <h2
            id="my-active-jobs-heading"
            className="text-base font-bold text-[#0F172A]"
          >
            My Active Assigned Jobs
          </h2>
          <span className="tabular-nums rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-2.5 py-0.5 text-xs font-semibold text-[#15803D]">
            {total} active assigned
          </span>
        </div>

        {isLoading ? (
          <div className="mt-4 space-y-3 animate-pulse">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="h-20 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]"
              />
            ))}
          </div>
        ) : errorMessage ? (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-4 text-sm text-[#B91C1C]"
          >
            <p className="font-semibold">{errorMessage}</p>
            <Button
              variant="dangerOutline"
              size="xs"
              onClick={() => void loadMyJobs()}
              className="mt-2.5 bg-white"
            >
              Retry
            </Button>
          </div>
        ) : jobs.length === 0 ? (
          <div className="mt-4 flex flex-col items-center rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-8 text-center">
            <NoJobsIllustration />
            <p className="mt-3 text-sm font-bold text-[#0F172A]">
              No active jobs assigned right now
            </p>
            <p className="mt-1 max-w-sm text-xs text-[#64748B]">
              When a dispatcher assigns a service visit to your schedule, it
              will appear here with timing and site instructions.
            </p>
          </div>
        ) : (
          <ul className="mt-4 space-y-3">
            {jobs.map((job) => (
              <li
                key={job.id}
                className="flex flex-col gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 transition-colors hover:border-[#CBD5E1] sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[#475569]">
                      {shortJobRef(job.id)}
                    </span>
                    <PriorityBadge priority={job.priority} />
                    <StatusBadge status={job.status} />
                  </div>
                  <p className="text-sm font-bold text-[#0F172A]">
                    {job.customerName}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#475569]">
                    <span className="inline-flex min-w-0 items-center gap-1">
                      <MapPin
                        className="h-3.5 w-3.5 shrink-0 text-[#64748B]"
                        aria-hidden="true"
                      />
                      <span className="truncate">{job.siteAddress}</span>
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 tabular-nums">
                      <CalendarClock
                        className="h-3.5 w-3.5 shrink-0 text-[#64748B]"
                        aria-hidden="true"
                      />
                      <span>
                        {formatScheduledWindow(
                          job.scheduledStartAt,
                          job.estimatedDurationMinutes,
                          businessTimezone,
                        )}
                      </span>
                    </span>
                  </div>
                </div>
                <Link
                  href={`/jobs/${job.id}`}
                  className="fsd-interactive-btn inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#DCE2EA] bg-white px-3.5 text-xs font-semibold text-[#0F172A] hover:border-[#B8C4D4] hover:bg-[#F8FAFC]"
                >
                  <span>Open Job</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
