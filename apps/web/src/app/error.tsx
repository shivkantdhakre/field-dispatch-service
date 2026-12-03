'use client';

import Link from 'next/link';
import { RefreshCw } from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';
import { UnavailableStateIllustration } from '@/components/illustrations/DispatchVisuals';
import { Button } from '@/components/ui/button';

export default function GlobalErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#FAF8F2] px-4 py-12 text-[#0B1D3A]">
      <div className="fsd-surface w-full max-w-md p-8 text-center">
        <div className="mb-4 flex justify-center">
          <BrandMark size="md" />
        </div>
        <div className="flex justify-center">
          <UnavailableStateIllustration />
        </div>
        <h1 className="mt-4 font-display text-2xl font-extrabold text-[#0B1D3A]">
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
          <Button asChild variant="outline" size="md">
            <Link href="/dashboard">Dashboard</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
