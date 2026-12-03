import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

export const buttonVariants = cva(
  'fsd-interactive-btn inline-flex shrink-0 items-center justify-center gap-2 rounded-xl text-sm font-semibold whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]/35 focus-visible:ring-offset-1 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-[#1D4ED8] text-white hover:bg-[#1740B8] shadow-xs',
        primary: 'bg-[#1D4ED8] text-white hover:bg-[#1740B8] shadow-xs',
        dark: 'bg-[#0B1D3A] text-white hover:bg-[#152D55] shadow-xs',
        butter:
          'border border-[#FACC15] bg-[#FEF08A] text-[#0B1D3A] hover:bg-[#FDE047] shadow-xs',
        hero:
          'bg-white text-[#1D4ED8] hover:bg-[#EFF6FF] shadow-md',
        secondary:
          'border border-[#DCE6F5] bg-white text-[#0B1D3A] hover:border-[#B6C8E2] hover:bg-[#F7FAFF]',
        subtle:
          'border border-[#BAE6FD] bg-[#E0F2FE] text-[#0B1D3A] hover:bg-[#BAE6FD]',
        outline:
          'border border-[#DCE6F5] bg-white text-[#0B1D3A] hover:border-[#B6C8E2] hover:bg-[#F7FAFF]',
        infoOutline:
          'border border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8] hover:bg-[#DBEAFE]',
        warning:
          'border border-[#FDE047] bg-[#FEF9C3] text-[#854D0E] hover:bg-[#FEF08A]',
        warningOutline:
          'border border-[#FDE047] bg-[#FFFBEB] text-[#854D0E] hover:bg-[#FEF9C3]',
        success: 'bg-[#15803D] text-white hover:bg-[#166534] shadow-xs',
        successOutline:
          'border border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D] hover:bg-[#DCFCE7]',
        danger: 'bg-[#B91C1C] text-white hover:bg-[#991B1B] shadow-xs',
        destructive: 'bg-[#B91C1C] text-white hover:bg-[#991B1B] shadow-xs',
        dangerOutline:
          'border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] hover:bg-[#FEE2E2]',
        ghost: 'text-[#475569] hover:bg-[#EFF6FF] hover:text-[#0B1D3A]',
      },
      size: {
        xs: 'h-7 px-2.5 text-xs rounded-lg',
        sm: 'h-8.5 px-3 text-xs rounded-lg',
        md: 'h-9.5 px-4 text-sm',
        lg: 'h-11 px-5 text-sm',
        icon: 'h-9 w-9 p-0',
      },
    },
    defaultVariants: {
      variant: 'secondary',
      size: 'md',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, type = 'button', ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        ref={ref}
        data-slot="button"
        {...(!asChild ? { type } : {})}
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';
