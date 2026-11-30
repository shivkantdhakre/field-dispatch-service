import { redirect } from 'next/navigation';
import { JobForm } from '@/components/JobForm';
import { getCurrentUser } from '@/lib/auth-server';
import { getBusinessTimezone } from '@/lib/server-env';

export const dynamic = 'force-dynamic';

export default async function NewJobPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }
  if (user.role !== 'DISPATCHER') {
    redirect('/my-jobs');
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Create Service Job
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          New jobs start as Unassigned. Technician assignment is managed
          separately.
        </p>
      </div>

      <JobForm mode="create" businessTimezone={getBusinessTimezone()} />
    </div>
  );
}
