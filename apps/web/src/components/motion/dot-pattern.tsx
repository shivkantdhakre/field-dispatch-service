'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';

/**
 * Adapted from Magic UI DotPattern (magicui.design/r/dot-pattern.json):
 * Deterministic dot stagger (no SSR Math.random hydration mismatch) and strict reduced-motion respect.
 */
interface DotPatternProps extends React.SVGProps<SVGSVGElement> {
  width?: number;
  height?: number;
  cx?: number;
  cy?: number;
  cr?: number;
  glow?: boolean;
  className?: string;
}

export function DotPattern({
  width = 20,
  height = 20,
  cx = 1,
  cy = 1,
  cr = 1.15,
  glow = false,
  className,
  ...props
}: DotPatternProps) {
  const id = useId();
  const shouldReduceMotion = useReducedMotion();
  const containerRef = useRef<SVGSVGElement>(null);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const updateDimensions = () => {
      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        setDimensions({ width: rect.width, height: rect.height });
      }
    };
    updateDimensions();
    const observer = new ResizeObserver(updateDimensions);
    if (containerRef.current) {
      observer.observe(containerRef.current);
    }
    return () => observer.disconnect();
  }, []);

  const cols = dimensions.width > 0 ? Math.ceil(dimensions.width / width) : 0;
  const rows = dimensions.height > 0 ? Math.ceil(dimensions.height / height) : 0;
  const dots = Array.from({ length: cols * rows }, (_, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    return {
      x: col * width + cx,
      y: row * height + cy,
      delay: ((col * 3 + row * 5) % 10) * 0.35,
      duration: 2.6 + ((col + row) % 4) * 0.5,
      accent: (col + row) % 7 === 0,
    };
  });

  const animateGlow = glow && !shouldReduceMotion;

  return (
    <svg
      ref={containerRef}
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute inset-0 h-full w-full text-[#CBD5E1]',
        className,
      )}
      {...props}
    >
      <defs>
        <radialGradient id={`${id}-glow`}>
          <stop offset="0%" stopColor="currentColor" stopOpacity="1" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
      </defs>
      {dots.map((dot) =>
        animateGlow && dot.accent ? (
          <motion.circle
            key={`${dot.x}-${dot.y}`}
            cx={dot.x}
            cy={dot.y}
            r={cr}
            fill={`url(#${id}-glow)`}
            initial={{ opacity: 0.35, scale: 1 }}
            animate={{ opacity: [0.35, 0.9, 0.35], scale: [1, 1.35, 1] }}
            transition={{
              duration: dot.duration,
              repeat: Infinity,
              repeatType: 'reverse',
              delay: dot.delay,
              ease: 'easeInOut',
            }}
          />
        ) : (
          <circle
            key={`${dot.x}-${dot.y}`}
            cx={dot.x}
            cy={dot.y}
            r={cr}
            fill="currentColor"
            opacity={0.55}
          />
        ),
      )}
    </svg>
  );
}
