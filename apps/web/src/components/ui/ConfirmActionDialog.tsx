'use client';

import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

export function ConfirmActionDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  tone = 'warning',
  isBusy = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning' | 'success';
  isBusy?: boolean;
  onConfirm: () => void;
}) {
  const toneIcon =
    tone === 'success' ? (
      <CheckCircle2 className="h-5 w-5 text-[#15803D]" aria-hidden="true" />
    ) : tone === 'danger' ? (
      <AlertTriangle className="h-5 w-5 text-[#B91C1C]" aria-hidden="true" />
    ) : (
      <Info className="h-5 w-5 text-[#854D0E]" aria-hidden="true" />
    );

  const iconBg =
    tone === 'success'
      ? 'border-[#BBF7D0] bg-[#F0FDF4]'
      : tone === 'danger'
        ? 'border-[#FECACA] bg-[#FEF2F2]'
        : 'border-[#FDE047] bg-[#FEF9C3]';

  const confirmVariant =
    tone === 'success'
      ? 'success'
      : tone === 'danger'
        ? 'danger'
        : 'primary';

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!isBusy) onOpenChange(next);
      }}
    >
      <DialogContent
        aria-label={title}
        showCloseButton={!isBusy}
        className="max-w-md"
      >
        <div className="flex items-start gap-3.5">
          <div
            className={cn(
              'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border',
              iconBg,
            )}
          >
            {toneIcon}
          </div>
          <DialogHeader className="min-w-0 flex-1">
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription className="overflow-wrap-anywhere">
              {description}
            </DialogDescription>
          </DialogHeader>
        </div>

        <DialogFooter className="mt-2">
          <Button
            variant="secondary"
            size="md"
            disabled={isBusy}
            onClick={() => onOpenChange(false)}
          >
            {cancelLabel}
          </Button>
          <Button
            variant={confirmVariant}
            size="md"
            disabled={isBusy}
            onClick={onConfirm}
          >
            {isBusy ? 'Processing…' : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
