import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const alertVariants = cva(
  'relative w-full rounded-2xl border px-4 py-3.5 text-sm [&>svg+div]:translate-y-[-2px] [&>svg]:absolute [&>svg]:top-4 [&>svg]:left-4',
  {
    variants: {
      variant: {
        default: 'border-[#DCE6F5] bg-white text-[#0B1D3A]',
        info: 'border-[#BAE6FD] bg-[#E0F2FE] text-[#0B1D3A]',
        warning: 'border-[#FDE047] bg-[#FEF9C3] text-[#854D0E]',
        success: 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]',
        destructive: 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export function Alert({
  className,
  variant,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & VariantProps<typeof alertVariants>) {
  return (
    <div
      role="alert"
      data-slot="alert"
      className={cn(alertVariants({ variant }), className)}
      {...props}
    />
  );
}

export function AlertTitle({
  className,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h4
      data-slot="alert-title"
      className={cn('font-semibold leading-none tracking-tight', className)}
      {...props}
    />
  );
}

export function AlertDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <div
      data-slot="alert-description"
      className={cn('mt-1 text-sm leading-relaxed', className)}
      {...props}
    />
  );
}
