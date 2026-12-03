import { cookies } from 'next/headers';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { UnavailableStateIllustration } from '@/components/illustrations/DispatchVisuals';
import { JobDetailClient } from '@/components/JobDetailClient';
import { getCurrentUser } from '@/lib/auth-server';
import { AUTH_COOKIE_NAME, isValidUuid } from '@/lib/bff';
import { getBusinessTimezone, getBackendApiUrl } from '@/lib/server-env';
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
          Job Unavailable
        </h1>
        <p className="mt-2 text-sm text-[#475569]">
          This job could not be found or is not assigned to your account.
        </p>
        <Link
          href={user.role === 'DISPATCHER' ? '/jobs' : '/my-jobs'}
          className="fsd-interactive-btn mt-6 inline-flex h-10 items-center gap-2 rounded-xl bg-[#1D4ED8] px-4 text-sm font-semibold text-white hover:bg-[#1E40AF]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>
            {user.role === 'DISPATCHER' ? 'Back to Jobs' : 'Back to My Jobs'}
          </span>
        </Link>
      </div>
    );
  }

  return (
    <JobDetailClient
      initialJob={job}
      role={user.role}
      currentUserId={user.id}
      businessTimezone={businessTimezone}
    />
  );
}
