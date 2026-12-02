'use client';

import { useEffect, useId } from 'react';
import {
  motion,
  motionValue,
  useReducedMotion,
  useSpring,
  useTransform,
  type MotionValue,
} from 'motion/react';
import useMeasure from 'react-use-measure';
import { cn } from '@/lib/utils';

/**
 * Adapted from Motion Primitives SlidingNumber (motion-primitives.com):
 * Uses semantic inline <span> elements so it composes validly inside <p>/<span>/<h1>,
 * enforces dir="ltr" so numeric digits never reverse in RTL layouts,
 * and respects prefers-reduced-motion.
 */
const TRANSITION = {
  type: 'spring' as const,
  stiffness: 320,
  damping: 26,
  mass: 0.35,
};

function Digit({ value, place }: { value: number; place: number }) {
  const valueRoundedToPlace = Math.floor(value / place) % 10;
  const initial = motionValue(valueRoundedToPlace);
  const animatedValue = useSpring(initial, TRANSITION);

  useEffect(() => {
    animatedValue.set(valueRoundedToPlace);
  }, [animatedValue, valueRoundedToPlace]);

  return (
    <span className="relative inline-flex h-[1.15em] w-[1ch] items-center justify-center overflow-x-visible overflow-y-clip leading-[1.15] tabular-nums">
      <span className="invisible inline-block" aria-hidden="true">
        0
      </span>
      {Array.from({ length: 10 }, (_, i) => (
        <DigitWheel key={i} mv={animatedValue} number={i} />
      ))}
    </span>
  );
}

function DigitWheel({ mv, number }: { mv: MotionValue<number>; number: number }) {
  const uniqueId = useId();
  const [ref, bounds] = useMeasure();

  const y = useTransform(mv, (latest) => {
    if (!bounds.height) return 0;
    const placeValue = latest % 10;
    const offset = (10 + number - placeValue) % 10;
    let memo = offset * bounds.height;
    if (offset > 5) memo -= 10 * bounds.height;
    return memo;
  });

  if (!bounds.height) {
    return (
      <span ref={ref} className="invisible absolute inline-block" aria-hidden="true">
        {number}
      </span>
    );
  }

  return (
    <motion.span
      style={{ y }}
      layoutId={`${uniqueId}-${number}`}
      className="absolute inset-0 flex items-center justify-center"
      transition={TRANSITION}
      ref={ref}
      aria-hidden="true"
    >
      {number}
    </motion.span>
  );
}

export function SlidingNumber({
  value,
  className,
}: {
  value: number;
  className?: string;
}) {
  const shouldReduceMotion = useReducedMotion();
  const formatted = Intl.NumberFormat('en-US').format(value);

  if (shouldReduceMotion || !Number.isInteger(value) || value >= 100000) {
    return (
      <span dir="ltr" className={cn('inline-block tabular-nums', className)}>
        {formatted}
      </span>
    );
  }

  const absValue = Math.abs(value);
  const digits = absValue.toString().split('');
  const places = digits.map((_, i) => Math.pow(10, digits.length - i - 1));

  return (
    <span
      dir="ltr"
      className={cn('inline-flex items-center tabular-nums', className)}
      aria-label={formatted}
    >
      <span className="sr-only">{formatted}</span>
      {value < 0 ? <span aria-hidden="true">-</span> : null}
      <span className="inline-flex items-center" aria-hidden="true">
        {digits.map((_, index) => (
          <Digit key={`pos-${places[index]}`} value={absValue} place={places[index]} />
        ))}
      </span>
    </span>
  );
}
