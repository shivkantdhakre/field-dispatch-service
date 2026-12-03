import { cookies } from 'next/headers';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight, Mail, ShieldCheck, Users } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { getCurrentUser } from '@/lib/auth-server';
import { AUTH_COOKIE_NAME } from '@/lib/bff';
import { getUserInitials, pluralizeEn } from '@/lib/format';
import { getBackendApiUrl } from '@/lib/server-env';
import { getTechnicianProfileVisual } from '@/lib/technician-avatars';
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

  const token = (await cookies()).get(AUTH_COOKIE_NAME)?.value;
  let technicians: ActiveTechnicianSummary[] = [];
  let errorMessage: string | null = null;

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
      errorMessage = 'Unable to load active technicians right now.';
    } else {
      technicians = (await response.json()) as ActiveTechnicianSummary[];
    }
  } catch {
    errorMessage = 'Unable to reach the technician roster service.';
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#0B1D3A]">
            Active Technicians
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            Field crew roster eligible for single and bulk service job
            assignments.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="sky" className="h-9 px-3 text-xs">
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="tabular-nums">
              {technicians.length} active{' '}
              {pluralizeEn(technicians.length, 'technician')}
            </span>
          </Badge>
          <Button asChild variant="primary" size="md">
            <Link href="/bulk-dispatch">
              <span>Open Bulk Dispatch</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="fsd-surface border-[#FECACA] bg-[#FEF2F2] p-6 text-sm font-medium text-[#B91C1C]"
        >
          {errorMessage}
        </div>
      ) : technicians.length === 0 ? (
        <div className="fsd-surface p-10 text-center">
          <Users
            className="mx-auto h-8 w-8 text-[#94A3B8]"
            aria-hidden="true"
          />
          <p className="mt-3 font-display text-lg font-extrabold text-[#0B1D3A]">
            No active technicians available
          </p>
          <p className="mt-1 text-sm text-[#475569]">
            Active technician accounts will appear here when enabled.
          </p>
        </div>
      ) : (
        <div className="fsd-surface overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-[#F5F8FD]">
                <TableHead>Name</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Account Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {technicians.map((tech) => {
                const visual = getTechnicianProfileVisual(tech.name);
                return (
                  <TableRow key={tech.id}>
                    <TableCell className="align-middle">
                      <div className="flex min-w-0 items-center gap-3">
                        <Avatar className="h-9 w-9 shrink-0">
                          {visual ? (
                            <AvatarImage
                              src={visual.avatarUrl}
                              alt={tech.name}
                            />
                          ) : null}
                          <AvatarFallback className="text-xs">
                            {getUserInitials(tech.name)}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <span className="overflow-wrap-anywhere block font-semibold text-[#0B1D3A]">
                            {tech.name}
                          </span>
                          {visual ? (
                            <span className="block text-xs text-[#64748B]">
                              {visual.specialty}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="align-middle text-[#475569]">
                      <span className="inline-flex min-w-0 items-center gap-1.5">
                        <Mail
                          className="h-3.5 w-3.5 shrink-0 text-[#64748B]"
                          aria-hidden="true"
                        />
                        <span className="overflow-wrap-anywhere">
                          {tech.email}
                        </span>
                      </span>
                    </TableCell>
                    <TableCell className="align-middle">
                      <Badge variant={tech.isActive ? 'success' : 'default'}>
                        <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                        <span>{tech.isActive ? 'Active' : 'Inactive'}</span>
                      </Badge>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
