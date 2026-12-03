import { cn } from '@/lib/utils';

interface BrandMarkProps {
  className?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  tone?: 'brand' | 'hero';
}

const SIZE_MAP = {
  xs: 'h-6 w-6',
  sm: 'h-8 w-8',
  md: 'h-9 w-9',
  lg: 'h-11 w-11',
} as const;

/**
 * Cohesive geometric brand emblem combining a four-point field beacon spark
 * and dual synchronized dispatch routes in royal cobalt, sky blue, and butter yellow.
 */
export function BrandMark({
  className,
  size = 'md',
  tone = 'brand',
}: BrandMarkProps) {
  const isHero = tone === 'hero';
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={cn(SIZE_MAP[size], 'shrink-0', className)}
    >
      <rect
        width="64"
        height="64"
        rx="16"
        fill={isHero ? '#FFFFFF' : '#1D4ED8'}
      />
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="14"
        stroke={isHero ? '#BAE6FD' : '#3B82F6'}
        strokeWidth="1.5"
      />
      {/* Synchronized routing arc */}
      <path
        d="M16 44C16 28.536 28.536 16 44 16"
        stroke={isHero ? '#93C5FD' : '#93C5FD'}
        strokeWidth="3"
        strokeLinecap="round"
        strokeOpacity="0.65"
      />
      <path
        d="M20 48C35.464 48 48 35.464 48 20"
        stroke={isHero ? '#38BDF8' : '#7DD3FC'}
        strokeWidth="3"
        strokeLinecap="round"
        strokeOpacity="0.85"
      />
      {/* Four-point precision dispatch spark */}
      <path
        d="M32 13L36.5 27.5L51 32L36.5 36.5L32 51L27.5 36.5L13 32L27.5 27.5L32 13Z"
        fill={isHero ? '#1D4ED8' : '#FFFFFF'}
      />
      {/* Butter-yellow center relay dot */}
      <circle
        cx="32"
        cy="32"
        r="4.5"
        fill="#FACC15"
        stroke={isHero ? '#FFFFFF' : '#1D4ED8'}
        strokeWidth="1.5"
      />
    </svg>
  );
}
