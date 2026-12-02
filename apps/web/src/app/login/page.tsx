import { redirect } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, CalendarCheck2, LockKeyhole, ShieldCheck } from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';
import { LoginForm } from '@/components/LoginForm';
import { DotPattern } from '@/components/motion/dot-pattern';
import { getCurrentUser } from '@/lib/auth-server';

export default async function LoginPage() {
  const sessionUser = await getCurrentUser();
  if (sessionUser) {
    redirect('/dashboard');
  }

  return (
    <main className="relative flex min-h-screen flex-col justify-center bg-[#FAF8F2] px-4 py-10 text-[#0B1D3A] sm:px-6">
      <DotPattern
        width={24}
        height={24}
        cr={1}
        className="opacity-30 [mask-image:radial-gradient(ellipse_at_center,white,transparent_80%)]"
      />

      <div className="relative mx-auto w-full max-w-4xl">
        <div className="mb-4">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-[#475569] transition-colors hover:bg-white hover:text-[#0B1D3A]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Field Service Dispatch</span>
          </Link>
        </div>

        <div className="grid overflow-hidden rounded-3xl border border-[#DCE6F5] bg-white shadow-xl lg:grid-cols-12">
          {/* Branded Operations Context Rail */}
          <div className="fsd-panel-cobalt flex flex-col justify-between p-7 text-white sm:p-8 lg:col-span-5">
            <div>
              <div className="flex items-center gap-3">
                <BrandMark tone="hero" size="md" />
                <div>
                  <p className="font-display text-lg font-extrabold tracking-tight text-white">
                    Field Service Dispatch
                  </p>
                  <p className="text-xs text-[#E0F2FE]">
                    Operations Control Plane
                  </p>
                </div>
              </div>

              <h1 className="mt-7 font-display text-4xl font-extrabold leading-[0.98] tracking-tight text-white">
                Coordinate crews without double bookings.
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-[#EFF6FF]">
                Sign in with your operational account to access dispatcher scheduling
                boards or technician mobile work orders.
              </p>
            </div>

            <ul className="mt-8 space-y-3 border-t border-white/20 pt-6 text-xs text-[#EFF6FF]">
              <li className="flex items-start gap-2.5">
                <ShieldCheck
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#FEF08A]"
                  aria-hidden="true"
                />
                <span>
                  Conflict-free assignment locks validated transactionally on the server
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CalendarCheck2
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#E0F2FE]"
                  aria-hidden="true"
                />
                <span>
                  Timezone-anchored schedules and schedule-versioned running-late alerts
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <LockKeyhole
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#FEF08A]"
                  aria-hidden="true"
                />
                <span>
                  Same-origin HTTP-only session cookie with strict role access boundaries
                </span>
              </li>
            </ul>
          </div>

          {/* Auth Entry Form */}
          <div className="bg-white p-7 sm:p-8 lg:col-span-7 lg:p-10">
            <div className="mb-6">
              <h2 className="font-display text-3xl font-extrabold tracking-tight text-[#0B1D3A]">
                Sign in to your workspace
              </h2>
              <p className="mt-1 text-sm text-[#475569]">
                Enter your dispatcher or technician credentials to continue.
              </p>
            </div>

            <LoginForm />
          </div>
        </div>
      </div>
    </main>
  );
}
