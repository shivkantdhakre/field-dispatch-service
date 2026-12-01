import Image from 'next/image';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  ArrowRight,
  CalendarCheck2,
  ClipboardList,
  ShieldCheck,
} from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';
import { getCurrentUser } from '@/lib/auth-server';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const user = await getCurrentUser();
  if (user) {
    redirect('/dashboard');
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F4F6F9] text-[#0F172A]">
      <header className="border-b border-[#DCE2EA] bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <BrandMark size="sm" />
            <span className="text-base font-bold tracking-tight text-[#0F172A]">
              Field Service Dispatch
            </span>
          </div>

          <Link
            href="/login"
            className="fsd-interactive-btn inline-flex h-9 items-center gap-2 rounded-lg bg-[#0E1726] px-4 text-sm font-semibold text-white hover:bg-[#18263D]"
          >
            <span>Sign in</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 items-center px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <div className="grid w-full items-center gap-8 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-6">
            <h1 className="text-3xl leading-[1.12] font-extrabold tracking-tight text-balance text-[#0F172A] sm:text-4xl lg:text-[2.65rem]">
              Field service dispatch built for conflict-free schedules
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-[#475569]">
              Coordinate plumbing, HVAC, electrical, and appliance repair teams
              from one operations workspace. Every technician slot is checked for
              overlaps before assignment, and every visit preserves parts, notes,
              and status changes in order.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                href="/login"
                className="fsd-interactive-btn inline-flex h-11 items-center gap-2 rounded-lg bg-[#1D4ED8] px-5 text-sm font-semibold text-white shadow-xs hover:bg-[#1E40AF]"
              >
                <span>Sign in to portal</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <span className="text-xs font-medium text-[#64748B]">
                Role-scoped access for dispatchers and technicians
              </span>
            </div>

            <dl className="mt-9 grid gap-4 border-t border-[#DCE2EA] pt-6 sm:grid-cols-3">
              <div className="flex items-start gap-2.5">
                <CalendarCheck2
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]"
                  aria-hidden="true"
                />
                <div>
                  <dt className="text-xs font-bold text-[#0F172A]">
                    No double-booking
                  </dt>
                  <dd className="mt-0.5 text-xs text-[#64748B]">
                    Overlapping time windows blocked before save
                  </dd>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <ClipboardList
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#0F766E]"
                  aria-hidden="true"
                />
                <div>
                  <dt className="text-xs font-bold text-[#0F172A]">
                    Immutable job history
                  </dt>
                  <dd className="mt-0.5 text-xs text-[#64748B]">
                    Parts used, field notes, and event timeline
                  </dd>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <ShieldCheck
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]"
                  aria-hidden="true"
                />
                <div>
                  <dt className="text-xs font-bold text-[#0F172A]">
                    Live late escalation
                  </dt>
                  <dd className="mt-0.5 text-xs text-[#64748B]">
                    Version-tracked alerts and daily CSV sheets
                  </dd>
                </div>
              </div>
            </dl>
          </div>

          <div className="lg:col-span-6">
            <div className="overflow-hidden rounded-2xl border border-[#DCE2EA] bg-white p-2.5 shadow-popover">
              <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#F4F6F9]">
                <Image
                  src="/images/dispatch-ops-hero.jpg"
                  alt="Field service dispatch route grid, non-overlapping schedule lanes, and repair instrumentation"
                  width={1376}
                  height={768}
                  priority
                  className="h-auto w-full object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
