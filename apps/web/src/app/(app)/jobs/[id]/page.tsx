import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PriorityBadge, StatusBadge, shortJobRef } from '@/components/JobBadges';
import { JobDetailActions } from '@/components/JobDetailActions';
import { getCurrentUser } from '@/lib/auth-server';
import { forwardJsonToBackend, isValidUuid } from '@/lib/bff';
import {
  formatDateTimeInBusinessTz,
  formatScheduledWindow,
} from '@/lib/datetime';
import { getBusinessTimezone } from '@/lib/server-env';
import type { JobRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function JobDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }

  const { id } = await params;
  const businessTimezone = getBusinessTimezone();

  const result = isValidUuid(id)
    ? await forwardJsonToBackend({
        path: `/jobs/${id}`,
        method: 'GET',
        requireAuth: true,
      })
    : { ok: false, status: 400, data: { message: 'Invalid job ID' } };

  if (!result.ok) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-xl font-bold text-slate-900">Job Unavailable</h1>
        <p className="mt-2 text-sm text-slate-600">
          {result.status === 404
            ? 'This job could not be found or is not assigned to your account.'
            : 'Unable to load job details.'}
        </p>
        <Link
          href="/jobs"
          className="mt-5 inline-block rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
        >
          Back to Jobs
        </Link>
      </div>
    );
  }

  const job = result.data as JobRecord;
  const isArchived = job.archivedAt !== null;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-semibold text-slate-500">
              {shortJobRef(job.id)}
            </span>
            <PriorityBadge priority={job.priority} />
            <StatusBadge status={job.status} />
            {isArchived ? (
              <span className="rounded-md border border-slate-300 bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-800">
                Archived
              </span>
            ) : null}
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
            {job.customerName}
          </h1>
          <p className="mt-1 text-sm text-slate-600">{job.siteAddress}</p>
        </div>

        <JobDetailActions job={job} role={user.role} />
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm md:col-span-2">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
            Work Details
          </h2>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
            {job.description}
          </p>

          <div className="grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
            <div>
              <p className="text-xs font-medium text-slate-500">
                Scheduled Window ({businessTimezone})
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {formatScheduledWindow(
                  job.scheduledStartAt,
                  job.estimatedDurationMinutes,
                  businessTimezone,
                )}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">
                Estimated Duration
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {job.estimatedDurationMinutes} minutes
              </p>
            </div>
          </div>

          {job.completionNote ? (
            <div className="border-t border-slate-100 pt-4">
              <p className="text-xs font-medium text-slate-500">
                Completion Note
              </p>
              <p className="mt-1 text-sm text-slate-800">
                {job.completionNote}
              </p>
            </div>
          ) : null}
        </div>

        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
            Metadata & Assignments
          </h2>

          <div>
            <p className="text-xs font-medium text-slate-500">
              Assigned Technicians
            </p>
            {job.assignedTechnicians.length > 0 ? (
              <ul className="mt-1.5 space-y-1 text-sm text-slate-800">
                {job.assignedTechnicians.map((tech) => (
                  <li key={tech.id} className="font-medium">
                    {tech.name}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-slate-500">
                No technicians assigned
              </p>
            )}
          </div>

          <div className="space-y-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
            <div>
              <span className="font-medium text-slate-500">Created by:</span>{' '}
              {job.createdBy.name}
            </div>
            <div>
              <span className="font-medium text-slate-500">
                Schedule version:
              </span>{' '}
              v{job.scheduleVersion}
            </div>
            <div>
              <span className="font-medium text-slate-500">Created:</span>{' '}
              {formatDateTimeInBusinessTz(job.createdAt, businessTimezone)}
            </div>
            <div>
              <span className="font-medium text-slate-500">Updated:</span>{' '}
              {formatDateTimeInBusinessTz(job.updatedAt, businessTimezone)}
            </div>
            {job.archivedAt ? (
              <div>
                <span className="font-medium text-slate-500">Archived:</span>{' '}
                {formatDateTimeInBusinessTz(job.archivedAt, businessTimezone)}
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <div>
        <Link
          href="/jobs"
          className="text-sm font-medium text-sky-700 hover:text-sky-900"
        >
          ← Back to jobs
        </Link>
      </div>
    </div>
  );
}
