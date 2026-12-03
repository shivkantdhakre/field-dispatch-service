'use client';

import type { ReactNode } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

export function ModalDialog({
  open,
  onOpenChange,
  title,
  ariaLabel,
  maxWidthClassName = 'max-w-2xl',
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  ariaLabel?: string;
  maxWidthClassName?: string;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-label={ariaLabel || title}
        showCloseButton={false}
        className={cn(
          'max-h-[90vh] w-[calc(100%-2rem)] overflow-y-auto p-0',
          maxWidthClassName,
        )}
      >
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <DialogDescription className="sr-only">{title}</DialogDescription>
        {children}
      </DialogContent>
    </Dialog>
  );
}
