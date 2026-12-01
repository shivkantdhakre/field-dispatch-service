import { cookies } from 'next/headers';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight, CheckCircle2, Mail, Users } from 'lucide-react';
import { getCurrentUser } from '@/lib/auth-server';
import { AUTH_COOKIE_NAME } from '@/lib/bff';
import { getBackendApiUrl } from '@/lib/server-env';
import type { ActiveTechnicianSummary } from '@/lib/types';

export const dynamic = 'force-dynamic';

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

export default async function TechniciansPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }
  if (user.role !== 'DISPATCHER') {
    redirect('/my-jobs');
  }

  const token = (await cookies()).get(AUTH_COOKIE_NAME)?.value;
  let technicians: ActiveTechnicianSummary[] = [];
  let loadError: string | null = null;

  try {
    const response = await fetch(`${getBackendApiUrl()}/technicians`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      cache: 'no-store',
    });

    if (!response.ok) {
      loadError = 'Unable to load technicians directory.';
    } else {
      technicians = (await response.json()) as ActiveTechnicianSummary[];
    }
  } catch {
    loadError = 'Network error while loading technicians directory.';
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">
              Active Technicians
            </h1>
            {!loadError ? (
              <span className="tabular-nums inline-flex items-center gap-1 rounded-md border border-[#DCE2EA] bg-white px-2.5 py-0.5 text-xs font-semibold text-[#475569]">
                <Users
                  className="h-3.5 w-3.5 text-[#1D4ED8]"
                  aria-hidden="true"
                />
                {technicians.length} eligible
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-sm text-[#475569]">
            Active field technicians eligible for job assignment. Manage crew
            slots from the dispatch queue or individual jobs.
          </p>
        </div>

        <Link
          href="/jobs"
          className="fsd-interactive-btn inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-[#0E1726] px-4 text-sm font-semibold text-white hover:bg-[#18263D]"
        >
          <span>Manage Job Assignments</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      {loadError ? (
        <div
          role="alert"
          className="fsd-surface border-[#FECACA] bg-[#FEF2F2] p-6 text-sm text-[#B91C1C]"
        >
          {loadError}
        </div>
      ) : technicians.length === 0 ? (
        <div className="fsd-surface p-10 text-center">
          <p className="text-base font-bold text-[#0F172A]">
            No active technicians found
          </p>
          <p className="mt-1 text-sm text-[#64748B]">
            Active technician accounts will appear here once provisioned.
          </p>
        </div>
      ) : (
        <div className="md:overflow-hidden md:rounded-2xl md:border md:border-[#DCE2EA] md:bg-white">
          <table className="block w-full text-sm md:table md:divide-y md:divide-[#E2E8F0]">
            <thead className="hidden bg-[#F8FAFC] text-left text-xs font-semibold uppercase tracking-wider text-[#475569] md:table-header-group">
              <tr>
                <th className="px-5 py-3.5">Name</th>
                <th className="px-5 py-3.5">Email</th>
                <th className="px-5 py-3.5">Account Status</th>
              </tr>
            </thead>
            <tbody className="block space-y-3 md:table-row-group md:space-y-0 md:divide-y md:divide-[#E2E8F0]">
              {technicians.map((tech) => (
                <tr
                  key={tech.id}
                  className="block rounded-2xl border border-[#DCE2EA] bg-white p-4 transition-colors md:table-row md:rounded-none md:border-0 md:p-0 md:hover:bg-[#F8FAFC]"
                >
                  <td className="block font-semibold text-[#0F172A] md:table-cell md:px-5 md:py-3.5">
                    <div className="flex items-center gap-3">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0E1726] text-[11px] font-bold text-white">
                        {initials(tech.name)}
                      </span>
                      <span>{tech.name}</span>
                    </div>
                  </td>
                  <td className="mt-1.5 flex items-center gap-1.5 break-all text-xs text-[#475569] md:mt-0 md:table-cell md:px-5 md:py-3.5 md:text-sm">
                    <Mail
                      className="h-3.5 w-3.5 shrink-0 text-[#64748B] md:hidden"
                      aria-hidden="true"
                    />
                    <span>{tech.email}</span>
                  </td>
                  <td className="mt-2.5 block md:mt-0 md:table-cell md:px-5 md:py-3.5">
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-2.5 py-0.5 text-xs font-semibold text-[#15803D]">
                      <CheckCircle2
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      {tech.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
