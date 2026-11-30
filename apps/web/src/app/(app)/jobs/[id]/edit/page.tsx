import Link from 'next/link';
import { redirect } from 'next/navigation';
import { JobForm } from '@/components/JobForm';
import { getCurrentUser } from '@/lib/auth-server';
import { forwardJsonToBackend, isValidUuid } from '@/lib/bff';
import { getBusinessTimezone } from '@/lib/server-env';
import type { JobRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function EditJobPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }
  if (user.role !== 'DISPATCHER') {
    redirect('/my-jobs');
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
        <h1 className="text-xl font-bold text-slate-900">Job Not Found</h1>
        <p className="mt-2 text-sm text-slate-600">
          The requested job could not be loaded for editing.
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

  if (job.archivedAt !== null) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-amber-200 bg-amber-50 p-8 shadow-sm">
        <h1 className="text-xl font-bold text-amber-900">
          Job Cannot Be Edited
        </h1>
        <p className="mt-2 text-sm text-amber-800">
          Archived jobs must be restored before editing.
        </p>
        <Link
          href={`/jobs/${job.id}`}
          className="mt-5 inline-block rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
        >
          Back to Job Details
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Edit Service Job
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {job.status === 'COMPLETED'
            ? 'Completed jobs allow descriptive corrections only; scheduled window and execution fields are locked.'
            : 'Updating scheduled date, start time, or duration increments the schedule version.'}
        </p>
      </div>

      <JobForm
        mode="edit"
        businessTimezone={businessTimezone}
        initialJob={job}
      />
    </div>
  );
}
