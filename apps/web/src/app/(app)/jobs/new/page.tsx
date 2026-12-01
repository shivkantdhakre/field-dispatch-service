import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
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
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link
          href="/jobs"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to All Jobs</span>
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#0F172A]">
          Create Service Job
        </h1>
        <p className="mt-1 text-sm text-[#475569]">
          New jobs start as Unassigned. Technicians can be assigned after
          creation without blocking initial intake.
        </p>
      </div>

      <JobForm mode="create" businessTimezone={getBusinessTimezone()} />
    </div>
  );
}
