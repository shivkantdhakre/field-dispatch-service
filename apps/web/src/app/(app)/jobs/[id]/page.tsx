import Link from 'next/link';
import { redirect } from 'next/navigation';
import { JobDetailClient } from '@/components/JobDetailClient';
import { getCurrentUser } from '@/lib/auth-server';
import { forwardJsonToBackend, isValidUuid } from '@/lib/bff';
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
    const backHref = user.role === 'DISPATCHER' ? '/jobs' : '/my-jobs';
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-xl font-bold text-slate-900">Job Unavailable</h1>
        <p className="mt-2 text-sm text-slate-600">
          {result.status === 404
            ? 'This job could not be found or is not assigned to your account.'
            : 'Unable to load job details.'}
        </p>
        <Link
          href={backHref}
          className="mt-5 inline-block rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
        >
          {user.role === 'DISPATCHER' ? 'Back to Jobs' : 'Back to My Jobs'}
        </Link>
      </div>
    );
  }

  const job = result.data as JobRecord;

  return (
    <JobDetailClient
      initialJob={job}
      role={user.role}
      currentUserId={user.id}
      businessTimezone={businessTimezone}
    />
  );
}
