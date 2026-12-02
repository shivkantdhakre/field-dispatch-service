import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Adapted from 21st.dev @sean0205/kbd-1 pattern for operational shortcut discovery.
 */
export function Kbd({
  className,
  ...props
}: React.HTMLAttributes<HTMLElement>) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-[#DCE6F5] bg-[#F7FAFF] px-1.5 font-mono text-[11px] font-semibold text-[#475569] shadow-[0_1px_0_#DCE6F5] select-none',
        className,
      )}
      {...props}
    />
  );
}
