import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';
import { UnavailableStateIllustration } from '@/components/illustrations/DispatchVisuals';
import { Button } from '@/components/ui/button';

export default function NotFoundPage() {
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
          Page Not Found
        </h1>
        <p className="mt-2 text-sm text-[#475569]">
          The requested operations route could not be found or is unavailable.
        </p>
        <Button asChild variant="primary" size="lg" className="mt-6">
          <Link href="/dashboard">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Return to Dashboard</span>
          </Link>
        </Button>
      </div>
    </main>
  );
}
