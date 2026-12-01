import { redirect } from 'next/navigation';
import { JobsListClient } from '@/components/JobsListClient';
import { getCurrentUser } from '@/lib/auth-server';
import { getBusinessTimezone } from '@/lib/server-env';

export const dynamic = 'force-dynamic';

export default async function BulkDispatchPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }
  if (user.role !== 'DISPATCHER') {
    redirect('/my-jobs');
  }

  return (
    <JobsListClient
      role={user.role}
      businessTimezone={getBusinessTimezone()}
      initialBulkMode={true}
    />
  );
}
