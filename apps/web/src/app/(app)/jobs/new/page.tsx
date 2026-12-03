import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  ArrowLeft,
  CalendarClock,
  Clock,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { JobForm } from '@/components/JobForm';
import { getCurrentUser } from '@/lib/auth-server';
import { getBusinessTimezone } from '@/lib/server-env';

export const dynamic = 'force-dynamic';

export default async function NewJobPage({
  searchParams,
}: {
  searchParams?: Promise<{ date?: string; time?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }
  if (user.role !== 'DISPATCHER') {
    redirect('/my-jobs');
  }

  const businessTimezone = getBusinessTimezone();
  const params = searchParams ? await searchParams : undefined;
  const defaultDate =
    params?.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date)
      ? params.date
      : undefined;
  const defaultTime =
    params?.time && /^\d{2}:\d{2}$/.test(params.time) ? params.time : undefined;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <Link
          href="/jobs"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to All Jobs</span>
        </Link>
        <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-[#0B1D3A]">
          Create Service Job
        </h1>
        <p className="mt-1 text-sm text-[#475569]">
          New jobs start as Unassigned. Technicians can be assigned after
          creation without blocking initial intake.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <JobForm
            mode="create"
            businessTimezone={businessTimezone}
            defaultDate={defaultDate}
            defaultTime={defaultTime}
          />
        </div>

        <aside className="space-y-4 lg:col-span-4">
          <div className="fsd-surface p-5">
            <h2 className="font-display text-sm font-bold text-[#0B1D3A]">
              Scheduling &amp; Validation Rules
            </h2>
            <ul className="mt-3.5 space-y-3 text-xs leading-relaxed text-[#475569]">
              <li className="flex items-start gap-2.5">
                <UserPlus
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]"
                  aria-hidden="true"
                />
                <span>
                  <strong className="font-semibold text-[#0B1D3A]">
                    Unassigned intake:
                  </strong>{' '}
                  Jobs enter the queue in Unassigned status so intake never blocks
                  on crew availability.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CalendarClock
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]"
                  aria-hidden="true"
                />
                <span>
                  <strong className="font-semibold text-[#0B1D3A]">
                    Business timezone lock:
                  </strong>{' '}
                  Dates and start times normalize directly to{' '}
                  <span className="font-mono font-semibold text-[#0B1D3A]">
                    {businessTimezone}
                  </span>
                  .
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Clock
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]"
                  aria-hidden="true"
                />
                <span>
                  <strong className="font-semibold text-[#0B1D3A]">
                    Duration bounds:
                  </strong>{' '}
                  Accepted work duration ranges from 1 to 1,440 minutes per work
                  order.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <ShieldCheck
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D]"
                  aria-hidden="true"
                />
                <span>
                  <strong className="font-semibold text-[#0B1D3A]">
                    Conflict protection:
                  </strong>{' '}
                  Schedule overlap checks enforce zero double-booking when
                  technicians are assigned.
                </span>
              </li>
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
