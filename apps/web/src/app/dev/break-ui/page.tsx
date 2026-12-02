import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { BreakUiHarnessClient } from '@/components/dev/BreakUiHarnessClient';

export const dynamic = 'force-dynamic';

export default function BreakUiDevPage() {
  if (process.env.NODE_ENV === 'production') {
    notFound();
  }

  return (
    <Suspense fallback={<div className="p-6 text-sm text-[#475569]">Loading harness…</div>}>
      <BreakUiHarnessClient />
    </Suspense>
  );
}
