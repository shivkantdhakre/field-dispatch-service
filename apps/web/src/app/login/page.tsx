import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  ArrowLeft,
  CalendarClock,
  ClipboardCheck,
  ShieldCheck,
} from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';
import { LoginForm } from '@/components/LoginForm';
import { getCurrentUser } from '@/lib/auth-server';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) {
    redirect('/dashboard');
  }

  return (
    <main className="flex min-h-screen flex-col justify-center bg-[#F4F6F9] px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-4xl">
        <div className="mb-4 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#475569] hover:text-[#0F172A]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to overview</span>
          </Link>
        </div>

        <div className="shadow-overlay grid overflow-hidden rounded-2xl border border-[#DCE2EA] bg-white lg:grid-cols-12">
          <div className="flex flex-col justify-between bg-[#0E1726] p-7 text-white sm:p-9 lg:col-span-5">
            <div>
              <div className="flex items-center gap-2.5">
                <BrandMark size="md" />
                <div>
                  <span className="block text-base font-bold tracking-tight text-white">
                    Field Service Dispatch
                  </span>
                </div>
              </div>

              <h1 className="mt-6 text-xl font-bold tracking-tight text-balance text-white sm:text-2xl">
                Dispatch and field operations portal
              </h1>
              <p className="mt-2.5 text-sm leading-relaxed text-[#CBD5E1]">
                Sign in with your assigned account to manage service schedules,
                dispatch crews, and log on-site work progress.
              </p>
            </div>

            <ul className="mt-8 space-y-3 border-t border-[#1E2E48] pt-6 text-xs text-[#CBD5E1]">
              <li className="flex items-center gap-2.5">
                <CalendarClock
                  className="h-4 w-4 shrink-0 text-[#38BDF8]"
                  aria-hidden="true"
                />
                <span>Real-time overlap validation on technician slots</span>
              </li>
              <li className="flex items-center gap-2.5">
                <ClipboardCheck
                  className="h-4 w-4 shrink-0 text-[#2DD4BF]"
                  aria-hidden="true"
                />
                <span>Stepwise field updates, parts ledger, and notes</span>
              </li>
              <li className="flex items-center gap-2.5">
                <ShieldCheck
                  className="h-4 w-4 shrink-0 text-[#F59E0B]"
                  aria-hidden="true"
                />
                <span>HttpOnly same-origin session protection</span>
              </li>
            </ul>
          </div>

          <div className="p-7 sm:p-9 lg:col-span-7">
            <div className="mx-auto max-w-md">
              <h2 className="text-xl font-bold tracking-tight text-[#0F172A]">
                Sign in to your account
              </h2>
              <p className="mt-1.5 text-sm text-[#475569]">
                Enter the email address and password assigned to your
                dispatcher or technician profile.
              </p>

              <div className="mt-6">
                <LoginForm />
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
