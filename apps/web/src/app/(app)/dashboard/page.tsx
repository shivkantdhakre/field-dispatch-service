import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth-server';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }

  const isDispatcher = user.role === 'DISPATCHER';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {isDispatcher ? 'Dispatch Operations' : 'Field Workspace'}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Signed in as <span className="font-medium">{user.name}</span> (
          {user.role}).
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">
            {isDispatcher ? 'Dispatch Queue' : 'Assigned Jobs'}
          </h2>
          <p className="mt-1.5 text-sm text-slate-600">
            {isDispatcher
              ? 'Create, review, edit, archive, restore, and assign technicians to service jobs without scheduling conflicts.'
              : 'View active service jobs currently assigned to your account.'}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link
              href={isDispatcher ? '/jobs' : '/my-jobs'}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
            >
              {isDispatcher ? 'Open All Jobs' : 'View My Jobs'}
            </Link>
            {isDispatcher ? (
              <>
                <Link
                  href="/jobs/new"
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                >
                  Create Job
                </Link>
                <Link
                  href="/technicians"
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                >
                  Technicians
                </Link>
              </>
            ) : null}
          </div>
        </div>

        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Planned Modules
          </p>
          <h2 className="mt-1 text-base font-semibold text-slate-800">
            Lifecycle, Parts & Analytics
          </h2>
          <p className="mt-1.5 text-sm text-slate-600">
            Job status transitions, parts usage, and full timeline notes arrive
            in Session 4. Dashboard KPIs, 14-day completion charts, bulk
            assignment, CSV export, and running-late alerts arrive in Session 5.
          </p>
        </div>
      </div>
    </div>
  );
}
