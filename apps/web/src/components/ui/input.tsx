import * as React from 'react';
import { cn } from '@/lib/utils';

export const inputBaseClasses =
  'flex w-full rounded-xl border border-[#DCE6F5] bg-white px-3.5 py-2 text-sm text-[#0B1D3A] placeholder:text-[#64748B] transition-colors hover:border-[#B6C8E2] focus-visible:border-[#1D4ED8] focus-visible:ring-2 focus-visible:ring-[#1D4ED8]/20 focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-[#F5F8FD] disabled:text-[#64748B]';

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    data-slot="input"
    className={cn('h-10', inputBaseClasses, className)}
    {...props}
  />
));
Input.displayName = 'Input';

export { Textarea } from './textarea';
