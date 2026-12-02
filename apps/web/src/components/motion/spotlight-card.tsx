'use client';

import React, { useRef, useState } from 'react';
import { cn } from '@/lib/utils';

/**
 * Adapted from React Bits SpotlightCard (reactbits.dev/r/SpotlightCard-TS-TW.json)
 * calibrated to soft royal-blue / sky sheen on crisp white cards.
 */
export function SpotlightCard({
  children,
  className,
  spotlightColor = 'rgba(29, 78, 216, 0.07)',
  ...props
}: React.HTMLAttributes<HTMLDivElement> & {
  spotlightColor?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ x: number; y: number } | null>(null);

  return (
    <div
      ref={containerRef}
      onMouseMove={(e) => {
        if (!containerRef.current) return;
        const rect = containerRef.current.getBoundingClientRect();
        setCoords({ x: e.clientX - rect.left, y: e.clientY - rect.top });
      }}
      onMouseLeave={() => setCoords(null)}
      className={cn(
        'relative overflow-hidden rounded-2xl border border-[#DCE6F5] bg-white transition-colors hover:border-[#B6C8E2]',
        className,
      )}
      {...props}
    >
      {coords ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-px opacity-100 transition-opacity duration-200"
          style={{
            background: `radial-gradient(280px circle at ${coords.x}px ${coords.y}px, ${spotlightColor}, transparent 75%)`,
          }}
        />
      ) : null}
      <div className="relative z-10">{children}</div>
    </div>
  );
}
