import { redirect } from 'next/navigation';
import { MyJobsClient } from '@/components/MyJobsClient';
import { getCurrentUser } from '@/lib/auth-server';
import { getBusinessTimezone } from '@/lib/server-env';

export const dynamic = 'force-dynamic';

export default async function MyJobsPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }
  if (user.role !== 'TECHNICIAN') {
    redirect('/jobs');
  }

  return (
    <MyJobsClient
      currentUserId={user.id}
      businessTimezone={getBusinessTimezone()}
    />
  );
}
