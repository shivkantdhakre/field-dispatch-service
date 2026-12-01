'use client';

import Link from 'next/link';
import { RefreshCw } from 'lucide-react';
import { UnavailableStateIllustration } from '@/components/illustrations/DispatchVisuals';
import { Button } from '@/components/ui/Button';

export default function GlobalErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#F4F6F9] px-4 py-12 text-[#0F172A]">
      <div className="fsd-surface w-full max-w-md p-8 text-center">
        <div className="flex justify-center">
          <UnavailableStateIllustration />
        </div>
        <h1 className="mt-4 text-xl font-bold text-[#0F172A]">
          Something Went Wrong
        </h1>
        <p className="mt-2 text-sm text-[#475569]">
          An unexpected interface error interrupted this view. Try reloading or
          return to the dashboard.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <Button variant="primary" size="md" onClick={reset}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Try Again</span>
          </Button>
          <Link
            href="/dashboard"
            className="fsd-interactive-btn inline-flex h-10 items-center rounded-lg border border-[#DCE2EA] bg-white px-4 text-sm font-semibold text-[#0F172A] hover:bg-[#F8FAFC]"
          >
            Dashboard
          </Link>
        </div>
      </div>
    </main>
  );
}
