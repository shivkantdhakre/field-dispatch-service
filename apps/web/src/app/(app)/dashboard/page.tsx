import { redirect } from 'next/navigation';
import { DispatcherDashboardClient } from '@/components/DispatcherDashboardClient';
import { TechnicianDashboardClient } from '@/components/TechnicianDashboardClient';
import { getCurrentUser } from '@/lib/auth-server';
import { getBusinessTimezone } from '@/lib/server-env';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }

  const businessTimezone = getBusinessTimezone();

  if (user.role === 'DISPATCHER') {
    return (
      <DispatcherDashboardClient
        userName={user.name}
        businessTimezone={businessTimezone}
      />
    );
  }

  return (
    <TechnicianDashboardClient
      userName={user.name}
      businessTimezone={businessTimezone}
    />
  );
}
