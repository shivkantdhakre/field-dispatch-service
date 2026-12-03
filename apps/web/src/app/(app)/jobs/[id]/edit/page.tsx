import { cookies } from 'next/headers';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { UnavailableStateIllustration } from '@/components/illustrations/DispatchVisuals';
import { JobForm } from '@/components/JobForm';
import { getCurrentUser } from '@/lib/auth-server';
import { AUTH_COOKIE_NAME, isValidUuid } from '@/lib/bff';
import { getBusinessTimezone, getBackendApiUrl } from '@/lib/server-env';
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
  const token = (await cookies()).get(AUTH_COOKIE_NAME)?.value;
  const businessTimezone = getBusinessTimezone();

  let job: JobRecord | null = null;
  if (isValidUuid(id)) {
    try {
      const response = await fetch(`${getBackendApiUrl()}/jobs/${id}`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        cache: 'no-store',
      });

      if (response.ok) {
        job = (await response.json()) as JobRecord;
      }
    } catch {
      job = null;
    }
  }

  if (!job) {
    return (
      <div className="fsd-surface mx-auto mt-6 max-w-lg p-8 text-center">
        <div className="flex justify-center">
          <UnavailableStateIllustration />
        </div>
        <h1 className="mt-4 font-display text-2xl font-extrabold text-[#0B1D3A]">
          Job Not Found
        </h1>
        <p className="mt-2 text-sm text-[#475569]">
          This service job does not exist or could not be loaded.
        </p>
        <Link
          href="/jobs"
          className="fsd-interactive-btn mt-6 inline-flex h-10 items-center gap-2 rounded-xl bg-[#1D4ED8] px-4 text-sm font-semibold text-white hover:bg-[#1E40AF]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Jobs</span>
        </Link>
      </div>
    );
  }

  if (job.archivedAt !== null) {
    return (
      <div className="fsd-surface mx-auto mt-6 max-w-lg p-8 text-center">
        <div className="flex justify-center">
          <UnavailableStateIllustration />
        </div>
        <h1 className="mt-4 font-display text-2xl font-extrabold text-[#0B1D3A]">
          Job Cannot Be Edited
        </h1>
        <p className="mt-2 text-sm text-[#475569]">
          Archived jobs are read-only. Restore the job first if schedule or
          work details need updating.
        </p>
        <Link
          href={`/jobs/${job.id}`}
          className="fsd-interactive-btn mt-6 inline-flex h-10 items-center gap-2 rounded-xl bg-[#1D4ED8] px-4 text-sm font-semibold text-white hover:bg-[#1E40AF]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Job Details</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link
          href={`/jobs/${job.id}`}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Job Details</span>
        </Link>
        <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-[#0B1D3A]">
          Edit Service Job
        </h1>
        <p className="mt-1 text-sm text-[#475569]">
          {job.status === 'COMPLETED'
            ? 'Completed jobs lock schedule fields and allow descriptive corrections only.'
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
