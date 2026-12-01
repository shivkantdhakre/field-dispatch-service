import {
  forwardRef,
  type InputHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { cn } from '@/lib/utils';

export const inputBaseClasses =
  'w-full rounded-lg border border-[#DCE2EA] bg-white px-3 py-2 text-sm text-[#0F172A] placeholder:text-[#64748B] transition-colors hover:border-[#B8C4D4] focus:border-[#1D4ED8] focus:outline-none disabled:cursor-not-allowed disabled:bg-[#F8FAFC] disabled:text-[#64748B]';

export const Input = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn('h-10', inputBaseClasses, className)}
    {...props}
  />
));
Input.displayName = 'Input';

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn('min-h-[88px]', inputBaseClasses, className)}
    {...props}
  />
));
Textarea.displayName = 'Textarea';
