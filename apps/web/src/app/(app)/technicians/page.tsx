import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth-server';
import { forwardJsonToBackend } from '@/lib/bff';
import type { ActiveTechnicianSummary } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function TechniciansPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }
  if (user.role !== 'DISPATCHER') {
    redirect('/my-jobs');
  }

  const result = await forwardJsonToBackend({
    path: '/technicians',
    method: 'GET',
    requireAuth: true,
  });

  const technicians = result.ok
    ? (result.data as ActiveTechnicianSummary[])
    : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Active Technicians
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Active field technicians eligible for job assignment. Assign or
            reassign technicians directly from the dispatch queue or job details.
          </p>
        </div>

        <Link
          href="/jobs"
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-slate-800"
        >
          Manage Job Assignments
        </Link>
      </div>

      {!technicians ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
          Unable to load active technicians.
        </div>
      ) : technicians.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <p className="text-base font-semibold text-slate-800">
            No active technicians found
          </p>
          <p className="mt-1 text-sm text-slate-500">
            Active technician accounts will appear here when available.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Availability Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {technicians.map((tech) => (
                  <tr key={tech.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {tech.name}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{tech.email}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                        {tech.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
