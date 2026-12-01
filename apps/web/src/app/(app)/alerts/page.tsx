import { redirect } from 'next/navigation';
import { LateAlertsClient } from '@/components/LateAlertsClient';
import { getCurrentUser } from '@/lib/auth-server';
import { getBusinessTimezone } from '@/lib/server-env';

export const dynamic = 'force-dynamic';

export default async function AlertsPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }
  if (user.role !== 'DISPATCHER') {
    redirect('/my-jobs');
  }

  return <LateAlertsClient businessTimezone={getBusinessTimezone()} />;
}
