import { redirect } from 'next/navigation';
import { JobsListClient } from '@/components/JobsListClient';
import { getCurrentUser } from '@/lib/auth-server';
import { getBusinessTimezone } from '@/lib/server-env';
import type { JobStatus } from '@/lib/types';

export const dynamic = 'force-dynamic';

const VALID_STATUSES = new Set<JobStatus>([
  'UNASSIGNED',
  'ASSIGNED',
  'EN_ROUTE',
  'ON_SITE',
  'COMPLETED',
]);

export default async function JobsPage({
  searchParams,
}: {
  searchParams?: Promise<{ status?: string; technicianId?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }
  if (user.role !== 'DISPATCHER') {
    redirect('/my-jobs');
  }

  const params = searchParams ? await searchParams : undefined;
  const initialStatus =
    params?.status && VALID_STATUSES.has(params.status as JobStatus)
      ? (params.status as JobStatus)
      : undefined;
  const initialTechnicianId =
    params?.technicianId && /^[0-9a-f-]{8,}$/i.test(params.technicianId)
      ? params.technicianId
      : undefined;

  return (
    <JobsListClient
      role={user.role}
      businessTimezone={getBusinessTimezone()}
      initialStatus={initialStatus}
      initialTechnicianId={initialTechnicianId}
    />
  );
}
