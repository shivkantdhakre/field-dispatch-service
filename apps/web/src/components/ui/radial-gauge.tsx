'use client';

import { useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';

/**
 * Adapted from 21st.dev radial statistics patterns for Direction 1's Today's Overview gauges.
 * Renders a crisp accessible SVG progress ring with tabular value & percentage readout.
 */
export function RadialGauge({
  value,
  total,
  label,
  sublabel,
  strokeColor = '#1D4ED8',
  trackColor = '#E8EFFA',
  className,
}: {
  value: number;
  total: number;
  label: string;
  sublabel?: string;
  strokeColor?: string;
  trackColor?: string;
  className?: string;
}) {
  const shouldReduceMotion = useReducedMotion();
  const pct = total > 0 ? Math.min(100, Math.round((value / total) * 100)) : 0;
  const radius = 21;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (pct / 100) * circumference;

  return (
    <div
      className={cn(
        'flex items-center gap-3 rounded-xl border border-[#DCE6F5] bg-white px-3.5 py-3',
        className,
      )}
    >
      <div className="relative flex h-13 w-13 shrink-0 items-center justify-center">
        <svg viewBox="0 0 52 52" className="h-13 w-13 -rotate-90" aria-hidden="true">
          <circle
            cx="26"
            cy="26"
            r={radius}
            fill="none"
            stroke={trackColor}
            strokeWidth="5"
          />
          <circle
            cx="26"
            cy="26"
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            className={cn(
              !shouldReduceMotion &&
                'transition-[stroke-dashoffset] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]',
            )}
          />
        </svg>
        <span className="tabular-nums absolute font-mono text-xs font-bold text-[#0B1D3A]">
          {value}
        </span>
      </div>

      <div className="min-w-0">
        <p className="tabular-nums font-mono text-xs font-bold text-[#0B1D3A]">
          {pct}%
        </p>
        <p className="truncate text-xs font-semibold text-[#334155]">{label}</p>
        {sublabel ? (
          <p className="truncate text-[11px] text-[#64748B]">{sublabel}</p>
        ) : null}
      </div>
    </div>
  );
}
