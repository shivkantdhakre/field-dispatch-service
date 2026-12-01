'use client';

import type { ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { motion } from 'motion/react';
import { cn } from '@/lib/utils';

interface ModalDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ariaLabel: string;
  title?: string;
  children: ReactNode;
  maxWidthClassName?: string;
}

export function ModalDialog({
  open,
  onOpenChange,
  ariaLabel,
  title,
  children,
  maxWidthClassName = 'max-w-2xl',
}: ModalDialogProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay asChild>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
            className="fixed inset-0 z-50 bg-[#0E1726]/55 backdrop-blur-[2px]"
          />
        </Dialog.Overlay>
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <Dialog.Content
            asChild
            aria-label={ariaLabel}
            aria-describedby={undefined}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
              className={cn(
                'shadow-overlay relative max-h-[90vh] w-full overflow-y-auto overscroll-contain rounded-2xl border border-[#DCE2EA] bg-white focus:outline-none',
                maxWidthClassName,
              )}
            >
              {title ? (
                <Dialog.Title className="sr-only">{title}</Dialog.Title>
              ) : (
                <Dialog.Title className="sr-only">{ariaLabel}</Dialog.Title>
              )}
              {children}
            </motion.div>
          </Dialog.Content>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
