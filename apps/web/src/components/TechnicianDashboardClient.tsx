'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Check,
  Copy,
  MapPin,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import { NoJobsIllustration } from '@/components/illustrations/DispatchVisuals';
import {
  PriorityBadge,
  StatusBadge,
  shortJobRef,
} from '@/components/JobBadges';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatScheduledWindow } from '@/lib/datetime';
import { pluralizeEn } from '@/lib/format';
import type { JobRecord, PaginatedJobsResponse } from '@/lib/types';
import { cn } from '@/lib/utils';

export function TechnicianDashboardClient({
  userName,
  businessTimezone,
}: {
  userName: string;
  businessTimezone: string;
}) {
  const [jobs, setJobs] = useState<JobRecord[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedJobId, setCopiedJobId] = useState<string | null>(null);

  const handleCopyAddress = async (job: JobRecord) => {
    try {
      await navigator.clipboard.writeText(job.siteAddress);
      setCopiedJobId(job.id);
      toast.success('Site address copied');
      window.setTimeout(() => {
        setCopiedJobId((prev) => (prev === job.id ? null : prev));
      }, 2000);
    } catch {
      toast.error('Unable to copy site address');
    }
  };

  const loadJobs = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const response = await fetch('/api/my-jobs?page=1&pageSize=5', {
        method: 'GET',
        cache: 'no-store',
      });
      const payload = (await response.json().catch(() => null)) as
        | PaginatedJobsResponse
        | { message?: string | string[] }
        | null;

      if (!response.ok) {
        const msg =
          payload && 'message' in payload
            ? Array.isArray(payload.message)
              ? payload.message.join(', ')
              : payload.message
            : null;
        setErrorMessage(msg || 'Unable to load your assigned jobs.');
        return;
      }

      const list = payload as PaginatedJobsResponse;
      setJobs(list.data);
      setTotal(list.meta.total);
    } catch {
      setErrorMessage('Network error while loading your active jobs.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadJobs();
  }, [loadJobs]);

  const nextJob = !isLoading && !errorMessage ? jobs[0] ?? null : null;
  const upcomingJobs = !isLoading && !errorMessage ? jobs.slice(1) : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#0B1D3A]">
            Field Workspace
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            Signed in as{' '}
            <strong className="font-semibold text-[#0B1D3A]">{userName}</strong>{' '}
            · Assigned schedule ({businessTimezone})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="md"
            onClick={() => void loadJobs()}
            disabled={isLoading}
          >
            <RefreshCw
              className={cn('h-3.5 w-3.5', isLoading && 'animate-spin')}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </Button>
          <Button asChild variant="primary" size="md">
            <Link href="/my-jobs">
              <span>View My Jobs</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </div>

      {/* Direction 1 Field Spotlight Card for Next Scheduled Visit */}
      {nextJob ? (
        <section
          aria-label="Next active visit"
          className="rounded-2xl border border-[#BFDBFE] bg-gradient-to-br from-white via-[#F5F8FD] to-[#EFF6FF] p-5 shadow-xs"
        >
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="butter">Next Active Visit</Badge>
                <span className="font-mono text-xs font-semibold text-[#64748B]">
                  {shortJobRef(nextJob.id)}
                </span>
                <PriorityBadge priority={nextJob.priority} />
                <StatusBadge status={nextJob.status} />
              </div>

              <h2 className="overflow-wrap-anywhere text-lg font-extrabold text-[#0B1D3A]">
                {nextJob.customerName}
              </h2>
              <p className="line-clamp-2 text-sm text-[#475569]">
                {nextJob.description}
              </p>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#334155]">
                <span className="inline-flex min-w-0 items-center gap-1.5 font-medium">
                  <MapPin
                    className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8]"
                    aria-hidden="true"
                  />
                  <span className="overflow-wrap-anywhere">
                    {nextJob.siteAddress}
                  </span>
                </span>
                <span className="tabular-nums inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[#0B1D3A]">
                  <CalendarClock
                    className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8]"
                    aria-hidden="true"
                  />
                  {formatScheduledWindow(
                    nextJob.scheduledStartAt,
                    nextJob.estimatedDurationMinutes,
                    businessTimezone,
                  )}
                </span>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleCopyAddress(nextJob)}
              >
                {copiedJobId === nextJob.id ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy Address</span>
                  </>
                )}
              </Button>
              <Button asChild variant="primary" size="md">
                <Link href={`/jobs/${nextJob.id}`}>
                  <span>Update Visit</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </div>
        </section>
      ) : null}

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0 border-b border-[#E8EFFA]">
          <CardTitle>My Active Assigned Jobs</CardTitle>
          {isLoading && total === null ? (
            <Skeleton className="h-6 w-28 rounded-full" />
          ) : (
            <Badge variant="sky" className="tabular-nums">
              {total ?? 0} active assigned
            </Badge>
          )}
        </CardHeader>

        <CardContent className="p-0">
          {isLoading ? (
            <div className="divide-y divide-[#E8EFFA]" aria-busy="true">
              {[1, 2].map((n) => (
                <div key={n} className="flex items-center justify-between gap-4 px-5 py-4">
                  <div className="min-w-0 flex-1 space-y-2">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="h-5 w-60" />
                    <Skeleton className="h-3.5 w-80 max-w-full" />
                  </div>
                  <Skeleton className="h-8 w-24 rounded-xl" />
                </div>
              ))}
            </div>
          ) : errorMessage ? (
            <div className="p-5">
              <Alert variant="destructive" className="pl-10">
                <AlertTriangle className="h-4 w-4 text-[#B91C1C]" aria-hidden="true" />
                <AlertDescription className="mt-0 flex flex-col gap-3">
                  <span>{errorMessage}</span>
                  <div>
                    <Button
                      variant="dangerOutline"
                      size="sm"
                      onClick={() => void loadJobs()}
                      className="bg-white"
                    >
                      Retry
                    </Button>
                  </div>
                </AlertDescription>
              </Alert>
            </div>
          ) : jobs.length === 0 ? (
            <div className="flex flex-col items-center px-5 py-10 text-center">
              <NoJobsIllustration />
              <p className="mt-4 font-display text-lg font-extrabold text-[#0B1D3A]">
                No active assigned jobs
              </p>
              <p className="mt-1 max-w-sm text-sm text-[#475569]">
                New dispatches assigned to you will appear here alongside your
                full queue in My Jobs.
              </p>
            </div>
          ) : upcomingJobs.length === 0 ? (
            <div className="flex flex-col justify-between gap-2 px-5 py-4 text-xs text-[#475569] sm:flex-row sm:items-center">
              <span>
                Your active assignment is highlighted above under{' '}
                <strong className="font-semibold text-[#0B1D3A]">
                  Next Active Visit
                </strong>
                . Open it to transition status, record parts, or add field
                notes.
              </span>
              <Link
                href="/my-jobs"
                className="shrink-0 font-semibold text-[#1D4ED8] hover:underline"
              >
                Open My Jobs queue →
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-[#E8EFFA]">
              {upcomingJobs.map((job) => (
                <div
                  key={job.id}
                  className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-[#F5F8FD]/70 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-[#64748B]">
                        {shortJobRef(job.id)}
                      </span>
                      <PriorityBadge priority={job.priority} />
                      <StatusBadge status={job.status} />
                    </div>
                    <p className="overflow-wrap-anywhere text-sm font-bold text-[#0B1D3A] sm:text-base">
                      {job.customerName}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#475569]">
                      <span className="inline-flex min-w-0 items-center gap-1">
                        <MapPin
                          className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8]"
                          aria-hidden="true"
                        />
                        <span className="overflow-wrap-anywhere">
                          {job.siteAddress}
                        </span>
                      </span>
                      <span className="tabular-nums inline-flex items-center gap-1 font-medium text-[#0B1D3A]">
                        <CalendarClock
                          className="h-3.5 w-3.5 shrink-0 text-[#64748B]"
                          aria-hidden="true"
                        />
                        {formatScheduledWindow(
                          job.scheduledStartAt,
                          job.estimatedDurationMinutes,
                          businessTimezone,
                        )}
                      </span>
                    </div>
                  </div>

                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="shrink-0 self-start sm:self-center"
                  >
                    <Link href={`/jobs/${job.id}`}>
                      <span>Open Job</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </Button>
                </div>
              ))}
            </div>
          )}

          {!isLoading && total !== null && total > jobs.length ? (
            <div className="border-t border-[#E8EFFA] bg-[#F5F8FD] px-5 py-2.5 text-xs text-[#475569]">
              Showing {jobs.length} of {total} active{' '}
              {pluralizeEn(total, 'assignment')}.{' '}
              <Link href="/my-jobs" className="font-semibold text-[#1D4ED8] hover:underline">
                View all in My Jobs
              </Link>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
