import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

export const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-tight whitespace-nowrap transition-colors',
  {
    variants: {
      variant: {
        default: 'border-[#DCE6F5] bg-[#F7FAFF] text-[#334155]',
        primary: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]',
        sky: 'border-[#BAE6FD] bg-[#E0F2FE] text-[#0369A1]',
        teal: 'border-[#BAE6FD] bg-[#E0F2FE] text-[#0B1D3A]',
        butter: 'border-[#FDE047] bg-[#FEF9C3] text-[#854D0E]',
        warning: 'border-[#FDE047] bg-[#FEF9C3] text-[#854D0E]',
        danger: 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]',
        success: 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]',
        dark: 'border-[#0B1D3A] bg-[#0B1D3A] text-white',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span
      data-slot="badge"
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  );
}
