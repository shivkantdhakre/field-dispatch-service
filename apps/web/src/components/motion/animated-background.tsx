'use client';

import {
  Children,
  cloneElement,
  type ReactElement,
  useId,
} from 'react';
import { AnimatePresence, motion, type Transition } from 'motion/react';
import { cn } from '@/lib/utils';

/**
 * Adapted from Motion Primitives AnimatedBackground (motion-primitives.com)
 * for layoutId segmented controls and interactive mode selectors.
 */
type ChildElement = ReactElement<{
  'data-id': string;
  className?: string;
  children?: React.ReactNode;
}>;

export function AnimatedBackground({
  children,
  activeId,
  className,
  transition = { type: 'spring', bounce: 0.15, duration: 0.28 },
}: {
  children: ChildElement[];
  activeId: string;
  className?: string;
  transition?: Transition;
}) {
  const uniqueId = useId();

  return Children.map(children, (child, index) => {
    const id = child.props['data-id'];
    const isActive = activeId === id;

    return cloneElement(
      child,
      {
        key: index,
        className: cn('relative inline-flex', child.props.className),
        'data-checked': isActive ? 'true' : 'false',
      } as Partial<ChildElement['props']>,
      <>
        <AnimatePresence initial={false}>
          {isActive ? (
            <motion.span
              layoutId={`animated-bg-${uniqueId}`}
              className={cn('pointer-events-none absolute inset-0 rounded-md', className)}
              transition={transition}
              initial={{ opacity: 0.9 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            />
          ) : null}
        </AnimatePresence>
        <span className="relative z-10 inline-flex items-center gap-1.5">
          {child.props.children}
        </span>
      </>,
    );
  });
}
