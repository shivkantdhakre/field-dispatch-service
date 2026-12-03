import * as React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SelectProps
  extends React.SelectHTMLAttributes<HTMLSelectElement> {
  wrapperClassName?: string;
}

/**
 * Native HTML <select> styled cleanly to match brand tokens.
 * Preserves Playwright selectOption() contracts and native mobile OS pickers.
 */
export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, wrapperClassName, children, ...props }, ref) => (
    <div className={cn('relative', wrapperClassName)}>
      <select
        ref={ref}
        data-slot="select"
        className={cn(
          'h-10 w-full appearance-none rounded-xl border border-[#DCE6F5] bg-white py-2 pr-9 pl-3.5 text-sm font-medium text-[#0B1D3A] transition-colors hover:border-[#B6C8E2] focus-visible:border-[#1D4ED8] focus-visible:ring-2 focus-visible:ring-[#1D4ED8]/20 focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-[#F5F8FD] disabled:text-[#64748B]',
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[#52627A]"
        aria-hidden="true"
      />
    </div>
  ),
);
Select.displayName = 'Select';
