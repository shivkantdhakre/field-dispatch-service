'use client';

import type { ReactNode } from 'react';
import { MotionConfig } from 'motion/react';
import { Toaster } from 'sonner';
import { TooltipProvider } from '@/components/ui/tooltip';

export function Providers({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <TooltipProvider delayDuration={350} skipDelayDuration={250}>
        {children}
        <Toaster
          position="bottom-right"
          duration={2800}
          closeButton
          richColors
          toastOptions={{
            style: {
              fontFamily: 'var(--font-sans)',
              borderRadius: '12px',
            },
          }}
        />
      </TooltipProvider>
    </MotionConfig>
  );
}
