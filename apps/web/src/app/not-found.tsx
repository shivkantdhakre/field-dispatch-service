import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';
import { UnavailableStateIllustration } from '@/components/illustrations/DispatchVisuals';

export default function NotFoundPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#F4F6F9] px-4 py-12 text-[#0F172A]">
      <div className="fsd-surface w-full max-w-md p-8 text-center">
        <div className="mb-4 flex justify-center">
          <BrandMark size="md" />
        </div>
        <div className="flex justify-center">
          <UnavailableStateIllustration />
        </div>
        <h1 className="mt-4 text-xl font-bold text-[#0F172A]">
          Page Not Found
        </h1>
        <p className="mt-2 text-sm text-[#475569]">
          The requested operations route could not be found or is unavailable.
        </p>
        <Link
          href="/dashboard"
          className="fsd-interactive-btn mt-6 inline-flex h-10 items-center gap-2 rounded-lg bg-[#0E1726] px-4 text-sm font-semibold text-white hover:bg-[#18263D]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Return to Dashboard</span>
        </Link>
      </div>
    </main>
  );
}
