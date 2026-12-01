import { cn } from '@/lib/utils';

interface BrandMarkProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_MAP = {
  sm: 'h-7 w-7',
  md: 'h-9 w-9',
  lg: 'h-11 w-11',
} as const;

export function BrandMark({ className, size = 'md' }: BrandMarkProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={cn(SIZE_MAP[size], 'shrink-0', className)}
    >
      <rect width="64" height="64" rx="14" fill="#0E1726" />
      <rect
        x="3.5"
        y="3.5"
        width="57"
        height="57"
        rx="11.5"
        stroke="#263B59"
        strokeWidth="1.5"
      />
      <path
        d="M17 44V26C17 22.6863 19.6863 20 23 20H37"
        stroke="#38BDF8"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M27 44H41C44.3137 44 47 41.3137 47 38V24"
        stroke="#F59E0B"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <circle
        cx="17"
        cy="44"
        r="5"
        fill="#1D4ED8"
        stroke="#93C5FD"
        strokeWidth="2"
      />
      <circle
        cx="47"
        cy="20"
        r="5"
        fill="#D97706"
        stroke="#FDE68A"
        strokeWidth="2"
      />
      <circle cx="32" cy="32" r="4" fill="#FFFFFF" />
    </svg>
  );
}
